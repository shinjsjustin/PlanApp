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

describe('Ticking or deleting a to-do keeps its mirror card in step', () => {
    let ownerId;
    let auth;
    let projectId;
    let frontierId;

    beforeEach(async () => {
        ownerId = await createTestUser(getConn());
        auth = { Authorization: authHeaderFor(ownerId) };
        const created = await request(app).post('/api/projects').set(auth).send({ title: 'P' });
        projectId = created.body.data.id;
        frontierId = (await sequencesRepo.findFrontier(getConn(), projectId)).id;
    });

    const makeTodo = (text) => todosRepo.create(getConn(), { projectId, text, sequenceId: frontierId });
    const track = async (todo) =>
        (await request(app).post('/api/track/items').set(auth).send({ todoId: todo.id, deadline: addDays(today(), 3) })).body
            .data.item;
    const trackIds = async () => (await request(app).get('/api/track').set(auth)).body.data.items.map((i) => i.id);

    it('PATCH status complete closes the open mirror card and it leaves the Track', async () => {
        const todo = await makeTodo('Order lumber');
        const card = await track(todo);

        const res = await request(app).patch(`/api/todos/${todo.id}`).set(auth).send({ status: 'complete' });

        expect(res.status).toBe(200);
        expect((await waitingRepo.findCard(getConn(), ownerId, card.id)).status).toBe('done');
        expect(await trackIds()).toEqual([]);
    });

    it('DELETE removes the mirror card through the foreign key', async () => {
        const todo = await makeTodo('Order lumber');
        const card = await track(todo);

        const res = await request(app).delete(`/api/todos/${todo.id}`).set(auth);

        expect(res.status).toBe(200);
        expect(await waitingRepo.findCard(getConn(), ownerId, card.id)).toBeNull();
        expect(await trackIds()).toEqual([]);
    });

    it('ticking a to-do with no mirror card changes no Waiting card', async () => {
        const tracked = await makeTodo('Tracked');
        const card = await track(tracked);
        const other = await makeTodo('Untracked');

        const res = await request(app).patch(`/api/todos/${other.id}`).set(auth).send({ status: 'complete' });

        expect(res.status).toBe(200);
        expect((await waitingRepo.findCard(getConn(), ownerId, card.id)).status).not.toBe('done');
        expect(await trackIds()).toEqual([card.id]);
    });
});
