'use strict';

// The exact bodies the Track screen sends, to the real handlers as Justin:
// GET with no body, POST {todoId, deadline}, PATCH {deadline}, Done {}, DELETE with no body.

const request = require('supertest');

const app = require('../../src/server');
const sequencesRepo = require('../../src/db/repositories/sequencesRepo');
const todosRepo = require('../../src/db/repositories/todosRepo');
const { addDays, localToday } = require('../../src/lib/localDate');
const { useTransaction, createTestUser } = require('../helpers/db');
const { authHeaderFor } = require('../helpers/auth');

const getConn = useTransaction();

describe('client payloads for Track', () => {
    test('GET, POST, PATCH, Done and DELETE accept the bodies the client sends', async () => {
        const userId = await createTestUser(getConn());
        const auth = { Authorization: authHeaderFor(userId) };
        const project = (await request(app).post('/api/projects').set(auth).send({ title: 'P' })).body.data;
        const frontier = await sequencesRepo.findFrontier(getConn(), project.id);
        const first = await todosRepo.create(getConn(), { projectId: project.id, text: 'one', sequenceId: frontier.id });
        const second = await todosRepo.create(getConn(), { projectId: project.id, text: 'two', sequenceId: frontier.id });
        const today = localToday('America/Los_Angeles');
        const deadline = addDays(today, 2);

        const listed = await request(app).get('/api/track').set(auth);
        const posted = await request(app).post('/api/track/items').set(auth).send({ todoId: first.id, deadline });
        const patched = await request(app)
            .patch(`/api/track/items/${posted.body.data.item.id}`)
            .set(auth)
            .send({ deadline: addDays(today, 4) });
        const doneCard = await request(app).post('/api/track/items').set(auth).send({ todoId: second.id, deadline });
        const done = await request(app).post(`/api/track/items/${doneCard.body.data.item.id}/done`).set(auth).send({});
        const deleted = await request(app).delete(`/api/track/items/${posted.body.data.item.id}`).set(auth);

        expect(listed.status).toBe(200);
        expect(listed.body.data.tray.map((t) => t.todoId)).toEqual([first.id, second.id]);
        expect(posted.status).toBe(201);
        expect(patched.body.data.item.dueDate).toBe(addDays(today, 4));
        expect(done.status).toBe(200);
        expect(deleted.body.data).toEqual({ id: posted.body.data.item.id, deleted: true });
    });
});
