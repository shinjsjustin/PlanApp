'use strict';

const request = require('supertest');

const app = require('../../src/server');
const todosRepo = require('../../src/db/repositories/todosRepo');
const projectsRepo = require('../../src/db/repositories/projectsRepo');
const { useTransaction, createTestUser } = require('../helpers/db');
const { authHeaderFor } = require('../helpers/auth');

const getConn = useTransaction();

/** A project made through the API, so it has its built-in Frontier. */
const createProject = async (ownerId) => {
    const created = await request(app)
        .post('/api/projects')
        .set('Authorization', authHeaderFor(ownerId))
        .send({ title: 'Build a drone' });
    expect(created.status).toBe(201);

    return created.body.data.id;
};

const getGraph = async (ownerId, projectId) => {
    const response = await request(app)
        .get(`/api/projects/${projectId}`)
        .set('Authorization', authHeaderFor(ownerId));

    return response.body.data;
};

const link = (ownerId, todoId, position) =>
    request(app)
        .put(`/api/todos/${todoId}/frontier`)
        .set('Authorization', authHeaderFor(ownerId))
        .send({ position });

const unlink = (ownerId, todoId) =>
    request(app)
        .delete(`/api/todos/${todoId}/frontier`)
        .set('Authorization', authHeaderFor(ownerId));

/** `[text, frontierPosition]` of the linked to-dos, in Frontier order. */
const linkedOrder = async (ownerId, projectId) => {
    const graph = await getGraph(ownerId, projectId);

    return graph.todos
        .filter((todo) => todo.frontierPosition !== null)
        .sort((a, b) => a.frontierPosition - b.frontierPosition)
        .map((todo) => [todo.text, todo.frontierPosition]);
};

const setup = async () => {
    const conn = getConn();
    const ownerId = await createTestUser(conn);
    const projectId = await createProject(ownerId);
    const a = await todosRepo.create(conn, { projectId, text: 'A' });
    const b = await todosRepo.create(conn, { projectId, text: 'B' });
    const c = await todosRepo.create(conn, { projectId, text: 'C' });

    return { conn, ownerId, projectId, a, b, c };
};

describe('linking a to-do into the Frontier', () => {
    test('PUT /api/todos/:id/frontier {"position":0} sets frontierPosition and leaves sequenceId alone', async () => {
        const { ownerId, projectId, a } = await setup();

        const response = await link(ownerId, a.id, 0);

        expect(response.status).toBe(200);
        expect(response.body.data).toMatchObject({ id: a.id, frontierPosition: 0, sequenceId: null });
        const graph = await getGraph(ownerId, projectId);
        const inGraph = graph.todos.find((todo) => todo.id === a.id);
        expect(inGraph).toMatchObject({ frontierPosition: 0, sequenceId: null });
    });

    test('linking at a position shifts later links and keeps them dense', async () => {
        const { ownerId, projectId, a, b, c } = await setup();

        await link(ownerId, a.id, 0);
        await link(ownerId, b.id, 1);
        await link(ownerId, c.id, 0);

        expect(await linkedOrder(ownerId, projectId)).toEqual([['C', 0], ['A', 1], ['B', 2]]);
    });

    test('linking an already linked to-do repositions it', async () => {
        const { ownerId, projectId, a, b } = await setup();
        await link(ownerId, a.id, 0);
        await link(ownerId, b.id, 1);

        const response = await link(ownerId, a.id, 1);

        expect(response.status).toBe(200);
        expect(await linkedOrder(ownerId, projectId)).toEqual([['B', 0], ['A', 1]]);
    });

    test('ticking or editing a linked to-do changes the one row both places read', async () => {
        const { ownerId, projectId, a } = await setup();
        await link(ownerId, a.id, 0);

        const patched = await request(app)
            .patch(`/api/todos/${a.id}`)
            .set('Authorization', authHeaderFor(ownerId))
            .send({ text: 'A edited', status: 'complete' });

        expect(patched.status).toBe(200);
        const graph = await getGraph(ownerId, projectId);
        const matching = graph.todos.filter((todo) => todo.id === a.id);
        expect(matching).toHaveLength(1);
        expect(matching[0]).toMatchObject({ text: 'A edited', status: 'complete', frontierPosition: 0 });
    });

    test('rejects a position past the end of the linked list with 400', async () => {
        const { ownerId, a } = await setup();

        const response = await link(ownerId, a.id, 1);

        expect(response.status).toBe(400);
    });

    test('rejects a malformed position with 400', async () => {
        const { ownerId, a } = await setup();

        const response = await request(app)
            .put(`/api/todos/${a.id}/frontier`)
            .set('Authorization', authHeaderFor(ownerId))
            .send({ position: 'first' });

        expect(response.status).toBe(400);
    });

    test('answers 400 for a to-do already filed in the Frontier sequence', async () => {
        const { ownerId, projectId, a } = await setup();
        const graph = await getGraph(ownerId, projectId);
        const frontier = graph.sequences.find((sequence) => sequence.isFrontier);
        await request(app)
            .put(`/api/todos/${a.id}/move`)
            .set('Authorization', authHeaderFor(ownerId))
            .send({ sequenceId: frontier.id, position: 0 });

        const response = await link(ownerId, a.id, 0);

        expect(response.status).toBe(400);
    });

    test("answers 404 for another owner's to-do and leaves it unlinked", async () => {
        const { conn, a } = await setup();
        const strangerId = await createTestUser(conn);

        const response = await link(strangerId, a.id, 0);

        expect(response.status).toBe(404);
        expect((await todosRepo.findById(conn, a.id)).frontier_position).toBeNull();
    });

    test('answers 409 for a project with no Frontier', async () => {
        const conn = getConn();
        const ownerId = await createTestUser(conn);
        const project = await projectsRepo.create(conn, { ownerId, title: 'Plain' });
        const todo = await todosRepo.create(conn, { projectId: project.id, text: 'A' });

        const response = await link(ownerId, todo.id, 0);

        expect(response.status).toBe(409);
    });
});

describe('unlinking a to-do from the Frontier', () => {
    test('DELETE /api/todos/:id/frontier unlinks and the rest stay 0..n-1', async () => {
        const { ownerId, projectId, a, b, c } = await setup();
        await link(ownerId, a.id, 0);
        await link(ownerId, b.id, 1);
        await link(ownerId, c.id, 2);

        const response = await unlink(ownerId, a.id);

        expect(response.status).toBe(200);
        expect(response.body.data).toMatchObject({ id: a.id, frontierPosition: null });
        expect(await linkedOrder(ownerId, projectId)).toEqual([['B', 0], ['C', 1]]);
    });

    test('unlinking a to-do that is not linked changes nothing', async () => {
        const { ownerId, projectId, a, b } = await setup();
        await link(ownerId, b.id, 0);

        const response = await unlink(ownerId, a.id);

        expect(response.status).toBe(200);
        expect(await linkedOrder(ownerId, projectId)).toEqual([['B', 0]]);
    });

    test("answers 404 for another owner's to-do", async () => {
        const { conn, ownerId, a } = await setup();
        await link(ownerId, a.id, 0);
        const strangerId = await createTestUser(conn);

        const response = await unlink(strangerId, a.id);

        expect(response.status).toBe(404);
        expect((await todosRepo.findById(conn, a.id)).frontier_position).toBe(0);
    });

    test('deleting a linked to-do closes the gap', async () => {
        const { ownerId, projectId, a, b, c } = await setup();
        await link(ownerId, a.id, 0);
        await link(ownerId, b.id, 1);
        await link(ownerId, c.id, 2);

        const response = await request(app)
            .delete(`/api/todos/${b.id}`)
            .set('Authorization', authHeaderFor(ownerId));

        expect(response.status).toBe(200);
        expect(await linkedOrder(ownerId, projectId)).toEqual([['A', 0], ['C', 1]]);
    });

    test('moving a linked to-do into the Frontier sequence unlinks it and closes the gap', async () => {
        const { ownerId, projectId, a, b, c } = await setup();
        await link(ownerId, a.id, 0);
        await link(ownerId, b.id, 1);
        await link(ownerId, c.id, 2);
        const graph = await getGraph(ownerId, projectId);
        const frontier = graph.sequences.find((sequence) => sequence.isFrontier);

        const response = await request(app)
            .put(`/api/todos/${a.id}/move`)
            .set('Authorization', authHeaderFor(ownerId))
            .send({ sequenceId: frontier.id, position: 0 });

        expect(response.status).toBe(200);
        expect(response.body.data).toMatchObject({ sequenceId: frontier.id, frontierPosition: null });
        expect(await linkedOrder(ownerId, projectId)).toEqual([['B', 0], ['C', 1]]);
    });

    test('moving a linked to-do to another sequence keeps it linked', async () => {
        const { ownerId, projectId, a } = await setup();
        await link(ownerId, a.id, 0);

        const response = await request(app)
            .put(`/api/todos/${a.id}/move`)
            .set('Authorization', authHeaderFor(ownerId))
            .send({ sequenceId: null, position: 0 });

        expect(response.status).toBe(200);
        expect(await linkedOrder(ownerId, projectId)).toEqual([['A', 0]]);
    });
});
