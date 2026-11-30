'use strict';

const request = require('supertest');

const app = require('../../src/server');
const todosRepo = require('../../src/db/repositories/todosRepo');
const { useTransaction, createTestUser } = require('../helpers/db');
const { authHeaderFor } = require('../helpers/auth');

const getConn = useTransaction();

const headers = (userId, actor) => ({ Authorization: authHeaderFor(userId), ...(actor && { 'X-Actor': actor }) });

const setup = async () => {
    const conn = getConn();
    const userId = await createTestUser(conn);
    const [project] = await conn.execute('INSERT INTO projects (owner_id, title) VALUES (?, ?)', [userId, 'P']);
    const [layer] = await conn.execute('INSERT INTO layers (project_id, position) VALUES (?, 0)', [project.insertId]);
    const [sequence] = await conn.execute(
        'INSERT INTO sequences (project_id, layer_id, title, position) VALUES (?, ?, ?, 0)',
        [project.insertId, layer.insertId, 'S']
    );

    return { userId, projectId: project.insertId, sequenceId: sequence.insertId };
};

const changesOf = async (userId, projectId) =>
    (await request(app).get(`/api/projects/${projectId}/overview`).set(headers(userId))).body.data.changes;

const complete = (userId, todoId, actor) =>
    request(app).patch(`/api/todos/${todoId}`).set(headers(userId, actor)).send({ status: 'complete' });

const addTodo = (userId, projectId, body, actor) =>
    request(app).post(`/api/projects/${projectId}/todos`).set(headers(userId, actor)).send(body);

describe('completing a to-do', () => {
    test('logs one todo_done change with the to-do text, and nothing on a repeat', async () => {
        const { userId, projectId } = await setup();
        const todo = await todosRepo.create(getConn(), { projectId, text: 'Wire the lights' });

        const first = await complete(userId, todo.id);
        await complete(userId, todo.id);

        const changes = await changesOf(userId, projectId);
        expect(first.status).toBe(200);
        expect(first.body.data.status).toBe('complete');
        expect(changes).toHaveLength(1);
        expect(changes[0]).toMatchObject({ kind: 'todo_done', text: 'Wire the lights', actor: 'justin' });
    });

    test('records bourne when X-Actor says so', async () => {
        const { userId, projectId } = await setup();
        const todo = await todosRepo.create(getConn(), { projectId, text: 'Ship' });

        await complete(userId, todo.id, 'bourne');

        expect((await changesOf(userId, projectId))[0].actor).toBe('bourne');
    });

    test('logs nothing when the patch does not complete it', async () => {
        const { userId, projectId } = await setup();
        const todo = await todosRepo.create(getConn(), { projectId, text: 'Reword me' });

        await request(app).patch(`/api/todos/${todo.id}`).set(headers(userId)).send({ text: 'Reworded' });

        expect(await changesOf(userId, projectId)).toEqual([]);
    });

    test('a bad X-Actor gives 400 and leaves the to-do open and unlogged', async () => {
        const { userId, projectId } = await setup();
        const todo = await todosRepo.create(getConn(), { projectId, text: 'Stay open' });

        const response = await complete(userId, todo.id, 'mallory');

        expect(response.status).toBe(400);
        expect((await todosRepo.findById(getConn(), todo.id)).status).not.toBe('complete');
        expect(await changesOf(userId, projectId)).toEqual([]);
    });
});

describe('adding a to-do', () => {
    test('logs one todo_added change naming the to-do', async () => {
        const { userId, projectId, sequenceId } = await setup();

        const response = await addTodo(userId, projectId, { text: 'Buy rope', sequenceId });

        const changes = await changesOf(userId, projectId);
        expect(response.status).toBe(201);
        expect(changes).toHaveLength(1);
        expect(changes[0]).toMatchObject({ kind: 'todo_added', text: 'Buy rope', actor: 'justin' });
    });

    test('records bourne when X-Actor says so', async () => {
        const { userId, projectId, sequenceId } = await setup();

        await addTodo(userId, projectId, { text: 'Buy rope', sequenceId }, 'bourne');

        expect((await changesOf(userId, projectId))[0].actor).toBe('bourne');
    });

    test('a bad X-Actor gives 400 and writes no to-do and no change', async () => {
        const { userId, projectId, sequenceId } = await setup();

        const response = await addTodo(userId, projectId, { text: 'Nope', sequenceId }, 'mallory');

        const [rows] = await getConn().execute('SELECT COUNT(*) AS n FROM todos WHERE project_id = ?', [projectId]);
        expect(response.status).toBe(400);
        expect(rows[0].n).toBe(0);
        expect(await changesOf(userId, projectId)).toEqual([]);
    });
});
