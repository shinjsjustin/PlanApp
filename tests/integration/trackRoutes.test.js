'use strict';

const request = require('supertest');

const app = require('../../src/server');
const todosRepo = require('../../src/db/repositories/todosRepo');
const sequencesRepo = require('../../src/db/repositories/sequencesRepo');
const waitingRepo = require('../../src/db/repositories/waitingRepo');
const trackRepo = require('../../src/db/repositories/trackRepo');
const cardTagsRepo = require('../../src/db/repositories/waitingCardTagsRepo');
const { addDays, localToday } = require('../../src/lib/localDate');
const { useTransaction, createTestUser } = require('../helpers/db');
const { authHeaderFor } = require('../helpers/auth');

const getConn = useTransaction();

const ZONE = 'America/Los_Angeles';
const today = () => localToday(ZONE);

describe('/api/track', () => {
    let ownerId;
    let auth;

    beforeEach(async () => {
        ownerId = await createTestUser(getConn());
        auth = { Authorization: authHeaderFor(ownerId) };
    });

    const makeProject = async (owner, title) => {
        const created = await request(app)
            .post('/api/projects')
            .set({ Authorization: authHeaderFor(owner) })
            .send({ title });
        const projectId = created.body.data.id;
        const frontier = await sequencesRepo.findFrontier(getConn(), projectId);
        return { projectId, frontierId: frontier.id };
    };

    const makeTodo = (project, text, sequenceId = project.frontierId) =>
        todosRepo.create(getConn(), { projectId: project.projectId, text, sequenceId });

    const post = (todoId, deadline, headers = auth) =>
        request(app).post('/api/track/items').set(headers).send({ todoId, deadline });

    const tagNamesOf = async (externalId) => {
        const card = await waitingRepo.findCard(getConn(), ownerId, externalId);
        return ((await cardTagsRepo.tagsForCards(getConn(), [card.id])).get(card.id) ?? []).map((t) => t.name);
    };

    describe('POST /items', () => {
        it('makes a dated justin card titled with the to-do, tagged with the project, and takes it off the Tray', async () => {
            const longTitle = 'P'.repeat(40);
            const project = await makeProject(ownerId, longTitle);
            const todo = await makeTodo(project, 'Order lumber');
            const deadline = addDays(today(), 3);

            const res = await post(todo.id, deadline);

            expect(res.status).toBe(201);
            expect(res.body.data.item).toMatchObject({
                todoId: todo.id,
                text: 'Order lumber',
                projectId: project.projectId,
                projectTitle: longTitle,
                dueDate: deadline,
            });
            const card = await waitingRepo.findCard(getConn(), ownerId, res.body.data.item.id);
            expect(card).toMatchObject({ card_owner: 'justin', title: 'Order lumber', due_date: deadline, time_zone: ZONE });
            expect(await tagNamesOf(card.external_id)).toEqual(['P'.repeat(32)]);
            const tray = await request(app).get('/api/track').set(auth);
            expect(tray.body.data.tray).toEqual([]);
        });

        it('uses the owner zone from waiting settings', async () => {
            await waitingRepo.setZone(getConn(), ownerId, 'Asia/Tokyo');
            const project = await makeProject(ownerId, 'P');
            const todo = await makeTodo(project, 'A');

            const res = await post(todo.id, addDays(today(), 3));

            const card = await waitingRepo.findCard(getConn(), ownerId, res.body.data.item.id);
            expect(card.time_zone).toBe('Asia/Tokyo');
        });

        it('accepts a linked to-do and today as the deadline', async () => {
            const project = await makeProject(ownerId, 'P');
            const other = await makeTodo(project, 'linked', null);
            await todosRepo.link(getConn(), other.id, 0);

            const res = await post(other.id, today());

            expect(res.status).toBe(201);
        });

        it('refuses a past deadline with 400', async () => {
            const project = await makeProject(ownerId, 'P');
            const todo = await makeTodo(project, 'A');

            const res = await post(todo.id, addDays(today(), -1));

            expect(res.status).toBe(400);
        });

        it('refuses a complete, non-Frontier or already tracked to-do with 409', async () => {
            const project = await makeProject(ownerId, 'P');
            const done = await makeTodo(project, 'done');
            await todosRepo.update(getConn(), done.id, { status: 'complete' });
            const outside = await makeTodo(project, 'outside', null);
            const tracked = await makeTodo(project, 'tracked');
            const deadline = addDays(today(), 2);
            await post(tracked.id, deadline);

            const statuses = [
                (await post(done.id, deadline)).status,
                (await post(outside.id, deadline)).status,
                (await post(tracked.id, deadline)).status,
            ];

            expect(statuses).toEqual([409, 409, 409]);
        });

        it("answers 404 for another owner's or a missing to-do", async () => {
            const otherId = await createTestUser(getConn());
            const theirs = await makeProject(otherId, 'Q');
            const todo = await makeTodo(theirs, 'theirs');
            const deadline = addDays(today(), 2);

            expect((await post(todo.id, deadline)).status).toBe(404);
            expect((await post(todo.id + 9999, deadline)).status).toBe(404);
        });
    });

    describe('PATCH /items/:id', () => {
        it('moves due_date and keeps tracked_at', async () => {
            const project = await makeProject(ownerId, 'P');
            const todo = await makeTodo(project, 'A');
            const created = (await post(todo.id, addDays(today(), 2))).body.data.item;
            const next = addDays(today(), 9);

            const res = await request(app).patch(`/api/track/items/${created.id}`).set(auth).send({ deadline: next });

            expect(res.status).toBe(200);
            expect(res.body.data.item).toEqual({ ...created, dueDate: next });
            const card = await waitingRepo.findCard(getConn(), ownerId, created.id);
            expect(card.due_date).toBe(next);
        });

        it('refuses a past deadline with 400 and another owner with 404', async () => {
            const project = await makeProject(ownerId, 'P');
            const todo = await makeTodo(project, 'A');
            const created = (await post(todo.id, addDays(today(), 2))).body.data.item;
            const strangerId = await createTestUser(getConn());

            const past = await request(app)
                .patch(`/api/track/items/${created.id}`)
                .set(auth)
                .send({ deadline: addDays(today(), -1) });
            const stranger = await request(app)
                .patch(`/api/track/items/${created.id}`)
                .set({ Authorization: authHeaderFor(strangerId) })
                .send({ deadline: today() });

            expect([past.status, stranger.status]).toEqual([400, 404]);
        });
    });

    describe('DELETE /items/:id', () => {
        it('removes the card and puts the to-do back in the Tray unticked', async () => {
            const project = await makeProject(ownerId, 'P');
            const todo = await makeTodo(project, 'A');
            const created = (await post(todo.id, addDays(today(), 2))).body.data.item;
            await todosRepo.update(getConn(), todo.id, { status: 'complete' });

            const res = await request(app).delete(`/api/track/items/${created.id}`).set(auth);

            expect(res.status).toBe(200);
            expect(res.body.data).toEqual({ id: created.id, deleted: true });
            expect(await waitingRepo.findCard(getConn(), ownerId, created.id)).toBeNull();
            expect((await todosRepo.findById(getConn(), todo.id)).status).toBe('incomplete');
            const list = await request(app).get('/api/track').set(auth);
            expect(list.body.data.tray.map((t) => t.todoId)).toEqual([todo.id]);
            expect(list.body.data.items).toEqual([]);
        });

        it('answers 404 for a card that is not a mirror', async () => {
            const card = await waitingRepo.createJustinCard(getConn(), ownerId, { title: 'plain', timeZone: ZONE });

            const res = await request(app).delete(`/api/track/items/${card.external_id}`).set(auth);

            expect(res.status).toBe(404);
        });
    });

    describe('POST /items/:id/done', () => {
        it('ticks the to-do, logs todo_done, and closes the card', async () => {
            const project = await makeProject(ownerId, 'P');
            const todo = await makeTodo(project, 'Order lumber');
            const created = (await post(todo.id, addDays(today(), 2))).body.data.item;

            const res = await request(app).post(`/api/track/items/${created.id}/done`).set(auth).send({});

            expect(res.status).toBe(200);
            expect(res.body.data.item).toEqual(created);
            expect((await todosRepo.findById(getConn(), todo.id)).status).toBe('complete');
            const [changes] = await getConn().execute('SELECT kind, text FROM project_changes WHERE project_id = ?', [
                project.projectId,
            ]);
            expect(changes).toEqual([{ kind: 'todo_done', text: 'Order lumber' }]);
            const [cards] = await getConn().execute('SELECT status FROM waiting_cards WHERE external_id = ?', [created.id]);
            expect(cards).toEqual([{ status: 'done' }]);
            const list = await request(app).get('/api/track').set(auth);
            expect(list.body.data.items).toEqual([]);
            expect(list.body.data.tray).toEqual([]);
        });

        it('answers 404 for a done or foreign card', async () => {
            const project = await makeProject(ownerId, 'P');
            const todo = await makeTodo(project, 'A');
            const created = (await post(todo.id, addDays(today(), 2))).body.data.item;
            await request(app).post(`/api/track/items/${created.id}/done`).set(auth).send({});

            const again = await request(app).post(`/api/track/items/${created.id}/done`).set(auth).send({});

            expect(again.status).toBe(404);
        });
    });

    describe('GET /', () => {
        it('returns today, the tray and items ordered by deadline', async () => {
            const project = await makeProject(ownerId, 'P');
            const a = await makeTodo(project, 'a');
            const b = await makeTodo(project, 'b');
            await makeTodo(project, 'c');
            await post(a.id, addDays(today(), 5));
            await post(b.id, addDays(today(), 1));

            const res = await request(app).get('/api/track').set(auth);

            expect(res.status).toBe(200);
            expect(res.body.data.today).toBe(today());
            expect(res.body.data.tray.map((t) => t.text)).toEqual(['c']);
            expect(res.body.data.items.map((i) => i.text)).toEqual(['b', 'a']);
        });

        it('pops an item past its deadline back to the Tray', async () => {
            const project = await makeProject(ownerId, 'P');
            const todo = await makeTodo(project, 'late');
            await trackRepo.createMirror(getConn(), ownerId, {
                todoId: todo.id,
                title: 'late',
                deadline: addDays(today(), -1),
                timeZone: ZONE,
            });

            const res = await request(app).get('/api/track').set(auth);

            expect(res.body.data.items).toEqual([]);
            expect(res.body.data.tray.map((t) => t.todoId)).toEqual([todo.id]);
        });

        it('answers 401 without a token', async () => {
            expect((await request(app).get('/api/track')).status).toBe(401);
        });
    });
});
