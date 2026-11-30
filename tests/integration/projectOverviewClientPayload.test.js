'use strict';

// The bodies the client hooks (useProjectOverview, useProjectNotes) send, posted
// to the real handlers as Justin: a bearer token and no X-Actor.

const request = require('supertest');

const app = require('../../src/server');
const { useTransaction, createTestUser } = require('../helpers/db');
const { authHeaderFor } = require('../helpers/auth');

const getConn = useTransaction();

const setup = async () => {
    const userId = await createTestUser(getConn());
    const [result] = await getConn().execute('INSERT INTO projects (owner_id, title) VALUES (?, ?)', [userId, 'P']);
    const base = `/api/projects/${result.insertId}`;
    const send = (method, path, body) => {
        const req = request(app)[method](`${base}/${path}`).set({ Authorization: authHeaderFor(userId) });
        return body === undefined ? req : req.send(body);
    };
    return { send };
};

describe('client payloads for the overview and notes hooks', () => {
    test('overview: purpose, blockers add, edit and clear', async () => {
        const { send } = await setup();

        const purpose = await send('put', 'purpose', { purpose: 'Ship it' });
        const added = await send('post', 'blockers', { title: 'Need key', detail: 'From ops' });
        const id = added.body.data.id;
        const edited = await send('patch', `blockers/${id}`, { title: 'Need new key', detail: null });
        const cleared = await send('post', `blockers/${id}/clear`);
        const overview = await send('get', 'overview');

        expect(purpose.status).toBe(200);
        expect(added.status).toBe(201);
        expect(edited.status).toBe(200);
        expect(edited.body.data).toMatchObject({ title: 'Need new key', detail: null });
        expect(cleared.status).toBe(200);
        expect(overview.status).toBe(200);
        expect(overview.body.data.purpose).toBe('Ship it');
        expect(overview.body.data.blockers).toEqual([]);
    });

    test('notes: create, list, update and delete', async () => {
        const { send } = await setup();

        const created = await send('post', 'notes', { text: 'Hello' });
        const id = created.body.data.id;
        const listed = await send('get', 'notes');
        const updated = await send('patch', `notes/${id}`, { text: 'Hello again' });
        const deleted = await send('delete', `notes/${id}`);

        expect(created.status).toBe(201);
        expect(listed.status).toBe(200);
        expect(listed.body.data.map((n) => n.text)).toEqual(['Hello']);
        expect(updated.status).toBe(200);
        expect(updated.body.data.text).toBe('Hello again');
        expect(deleted.status).toBe(200);
    });
});
