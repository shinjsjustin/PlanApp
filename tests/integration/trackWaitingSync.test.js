'use strict';

const request = require('supertest');

const app = require('../../src/server');
const todosRepo = require('../../src/db/repositories/todosRepo');
const sequencesRepo = require('../../src/db/repositories/sequencesRepo');
const waitingRepo = require('../../src/db/repositories/waitingRepo');
const { addDays, localToday } = require('../../src/lib/localDate');
const { useTransaction, createTestUser } = require('../helpers/db');
const { authHeaderFor } = require('../helpers/auth');

const getConn = useTransaction();

const today = () => localToday('America/Los_Angeles');

describe('Track and Waiting share one mirror card', () => {
    let ownerId;
    let auth;
    let todo;
    let projectId;
    let card;

    beforeEach(async () => {
        ownerId = await createTestUser(getConn());
        auth = { Authorization: authHeaderFor(ownerId) };
        const created = await request(app).post('/api/projects').set(auth).send({ title: 'P' });
        projectId = created.body.data.id;
        const frontier = await sequencesRepo.findFrontier(getConn(), projectId);
        todo = await todosRepo.create(getConn(), { projectId, text: 'Order lumber', sequenceId: frontier.id });
        const tracked = await request(app)
            .post('/api/track/items')
            .set(auth)
            .send({ todoId: todo.id, deadline: addDays(today(), 3) });
        card = tracked.body.data.item;
    });

    const waiting = (method, path, body) => request(app)[method](`/api/waiting/cards/${card.id}${path}`).set(auth).send(body);
    const trackIds = async () => (await request(app).get('/api/track').set(auth)).body.data.items.map((i) => i.id);

    it('Done ticks the to-do, logs todo_done, closes the card with no tray line, and leaves the Track', async () => {
        const res = await waiting('post', '/done', {});

        expect(res.status).toBe(200);
        expect((await todosRepo.findById(getConn(), todo.id)).status).toBe('complete');
        const [changes] = await getConn().execute('SELECT kind, text FROM project_changes WHERE project_id = ?', [projectId]);
        expect(changes).toContainEqual({ kind: 'todo_done', text: 'Order lumber' });
        expect(await waitingRepo.listTray(getConn(), ownerId)).toEqual([]);
        expect((await waitingRepo.findCard(getConn(), ownerId, card.id)).status).toBe('done');
        expect(await trackIds()).toEqual([]);
    });

    it('deleting the card returns the to-do to the Tray unticked', async () => {
        const res = await waiting('delete', '');

        expect(res.status).toBe(200);
        expect((await todosRepo.findById(getConn(), todo.id)).status).not.toBe('complete');
        const tray = await request(app).get('/api/track').set(auth);
        expect(tray.body.data.tray.map((t) => t.todoId)).toEqual([todo.id]);
    });

    it('refuses clearing the dueDate with 400 and moves the Track deadline on a new one', async () => {
        const cleared = await waiting('patch', '', { dueDate: null });
        const next = addDays(today(), 8);
        const moved = await waiting('patch', '', { dueDate: next });

        expect(cleared.status).toBe(400);
        expect(moved.status).toBe(200);
        const items = (await request(app).get('/api/track').set(auth)).body.data.items;
        expect(items.map((i) => i.dueDate)).toEqual([next]);
    });

    describe('a reply survives the deadline', () => {
        const api = (method, path, body) => request(app)[method](`/api/waiting${path}`).set(auth).send(body);

        const passDeadline = () =>
            getConn().execute('UPDATE waiting_cards SET due_date = ? WHERE owner_id = ? AND external_id = ?', [
                addDays(today(), -1),
                ownerId,
                card.id,
            ]);

        const feedLines = async () =>
            (await api('get', '/feed')).body.data.batches.flatMap((b) => b.lines.map((l) => [l.cardId, l.replyText]));

        const expectBackInTray = async () => {
            const { data } = (await request(app).get('/api/track').set(auth)).body;
            expect(data.items).toEqual([]);
            expect(data.tray.map((t) => t.todoId)).toEqual([todo.id]);
        };

        it('keeps an unsent line, which still sends after the deadline', async () => {
            await waiting('post', '/reply', { text: 'Friday' });
            await passDeadline();

            await expectBackInTray();
            const sent = await api('post', '/tray/send', {});

            expect(sent.status).toBe(201);
            expect(await feedLines()).toEqual([[card.id, 'Friday']]);
            await expectBackInTray();
            expect((await waitingRepo.findCard(getConn(), ownerId, card.id)).status).toBe('done');
        });

        it('keeps the line of a batch sent but not yet received', async () => {
            await waiting('post', '/reply', { text: 'Friday' });
            await api('post', '/tray/send', {});
            await passDeadline();

            await expectBackInTray();
            expect(await feedLines()).toEqual([[card.id, 'Friday']]);
        });
    });
});
