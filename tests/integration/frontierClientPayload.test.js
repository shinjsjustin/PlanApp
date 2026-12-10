'use strict';

// The requests useProjectMutations sends to link and unlink a to-do — PUT with
// exactly {position}, DELETE with no body — sent to the real handlers as Justin:
// a bearer token and no X-Actor.

const request = require('supertest');

const app = require('../../src/server');
const todosRepo = require('../../src/db/repositories/todosRepo');
const { useTransaction, createTestUser } = require('../helpers/db');
const { authHeaderFor } = require('../helpers/auth');

const getConn = useTransaction();

const setup = async () => {
    const userId = await createTestUser(getConn());
    const created = await request(app)
        .post('/api/projects')
        .set({ Authorization: authHeaderFor(userId) })
        .send({ title: 'P' });
    const todo = await todosRepo.create(getConn(), { projectId: created.body.data.id, text: 'A' });
    return { userId, todoId: todo.id };
};

describe('client payloads for linking to the Frontier', () => {
    test('PUT {"position":0} links and a bodyless DELETE unlinks', async () => {
        const { userId, todoId } = await setup();
        const auth = { Authorization: authHeaderFor(userId) };

        const linked = await request(app).put(`/api/todos/${todoId}/frontier`).set(auth).send({ position: 0 });
        const unlinked = await request(app).delete(`/api/todos/${todoId}/frontier`).set(auth);

        expect(linked.status).toBe(200);
        expect(linked.body.data).toMatchObject({ id: todoId, frontierPosition: 0 });
        expect(unlinked.status).toBe(200);
        expect(unlinked.body.data).toMatchObject({ id: todoId, frontierPosition: null });
    });
});
