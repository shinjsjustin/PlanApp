'use strict';

const request = require('supertest');

const app = require('../../src/server');
const gatesRepo = require('../../src/db/repositories/gatesRepo');
const { useTransaction, createTestUser } = require('../helpers/db');
const { authHeaderFor } = require('../helpers/auth');

const getConn = useTransaction();

const HOUR = 60 * 60 * 1000;
const in24h = () => new Date(Date.now() + 24 * HOUR).toISOString();
const gate = (overrides = {}) => ({
    title: 'Plan the trip',
    area: 'Travel',
    kind: 'plan',
    ahead: 'Book flights',
    ifNothing: 'Keep the dates',
    minWindowHours: 0,
    ...overrides,
});

const call = (method, userId, path, { body, actor, query } = {}) => {
    let req = request(app)[method](`/api/waiting${path}`).set({ Authorization: authHeaderFor(userId) });
    if (actor) req = req.set('X-Actor', actor);
    if (query) req = req.query(query);
    return body === undefined ? req : req.send(body);
};
const putGate = (userId, id, body = gate(), actor) => call('put', userId, `/gates/${id}`, { body, actor });
const press = (userId, id, body) => call('post', userId, `/gates/${id}/press`, { body });
const feed = async (userId) => (await call('get', userId, '/feed', { query: { since: '0' } })).body.data.events;
const setClosesAt = (userId, externalId, date) =>
    getConn().execute('UPDATE waiting_gates SET closes_at = ? WHERE owner_id = ? AND external_id = ?', [
        date.toISOString().slice(0, 23).replace('T', ' '),
        userId,
        externalId,
    ]);

describe('PUT /api/waiting/gates/:id', () => {
    test('201 opens with a computed future close and logs opened by the actor', async () => {
        const userId = await createTestUser(getConn());

        const response = await putGate(userId, 'g1', gate({ minWindowHours: 48 }), 'bourne');

        expect(response.status).toBe(201);
        expect(response.body.data.gate).toMatchObject({ id: 'g1', title: 'Plan the trip', status: 'open', outcome: null });
        expect(Date.parse(response.body.data.gate.closesAt)).toBeGreaterThan(Date.now() + 48 * HOUR);
        expect(await feed(userId)).toEqual([expect.objectContaining({ gateId: 'g1', kind: 'opened', actor: 'bourne' })]);
    });

    test('200 on resend keeps times and outcome and changes the text', async () => {
        const userId = await createTestUser(getConn());
        const first = (await putGate(userId, 'g1')).body.data.gate;
        await press(userId, 'g1', { choice: 'hold' });

        const again = await putGate(userId, 'g1', gate({ title: 'Renamed' }));

        expect(again.status).toBe(200);
        expect(again.body.data.gate).toMatchObject({
            title: 'Renamed',
            openedAt: first.openedAt,
            closesAt: first.closesAt,
            outcome: 'held',
        });
        expect((await feed(userId)).map((e) => e.kind)).toEqual(['opened', 'held', 'edited']);
    });

    test('422 for a closesAt in the past and nothing is stored', async () => {
        const userId = await createTestUser(getConn());

        const response = await putGate(userId, 'g1', gate({ closesAt: new Date(Date.now() - HOUR).toISOString() }));

        expect(response.status).toBe(422);
        expect(response.body.error).toBe('closesAt must be in the future');
        expect(await feed(userId)).toEqual([]);
    });

    test('accepts a future closesAt as given', async () => {
        const userId = await createTestUser(getConn());
        const closesAt = in24h();

        const response = await putGate(userId, 'g1', gate({ closesAt }));

        expect(response.body.data.gate.closesAt).toBe(closesAt);
    });

    test.each([
        ['a bad actor', 'g1', gate(), 'mallory'],
        ['a bad id', 'bad%20id!', gate(), undefined],
        ['an unknown field', 'g1', gate({ extra: 1 }), undefined],
        ['a bad kind', 'g1', gate({ kind: 'other' }), undefined],
    ])('400 for %s', async (_label, id, body, actor) => {
        const userId = await createTestUser(getConn());

        const response = await call('put', userId, `/gates/${id}`, { body, actor });

        expect(response.status).toBe(400);
        expect(await feed(userId)).toEqual([]);
    });
});

describe('PATCH /api/waiting/gates/:id and POST /:id/close', () => {
    test('patch edits the given fields and logs edited', async () => {
        const userId = await createTestUser(getConn());
        await putGate(userId, 'g1');
        const closesAt = in24h();

        const response = await call('patch', userId, '/gates/g1', { body: { ahead: 'New ahead', closesAt }, actor: 'bourne' });

        expect(response.status).toBe(200);
        expect(response.body.data.gate).toMatchObject({ ahead: 'New ahead', title: 'Plan the trip', closesAt });
        expect(await feed(userId)).toEqual([
            expect.objectContaining({ kind: 'opened' }),
            expect.objectContaining({ kind: 'edited', actor: 'bourne' }),
        ]);
    });

    test('patch 422 for a past closesAt, 400 for an empty patch, 404 for an unknown gate', async () => {
        const userId = await createTestUser(getConn());
        await putGate(userId, 'g1');

        const past = await call('patch', userId, '/gates/g1', { body: { closesAt: new Date(Date.now() - HOUR).toISOString() } });
        const empty = await call('patch', userId, '/gates/g1', { body: {} });
        const missing = await call('patch', userId, '/gates/nope', { body: { title: 'x' } });

        expect([past.status, empty.status, missing.status]).toEqual([422, 400, 404]);
        expect(await feed(userId)).toHaveLength(1);
    });

    test('close closes the gate and logs closed; 404 for another owner', async () => {
        const userId = await createTestUser(getConn());
        const otherId = await createTestUser(getConn());
        await putGate(userId, 'g1');

        const stranger = await call('post', otherId, '/gates/g1/close', { body: {} });
        const response = await call('post', userId, '/gates/g1/close', { body: {}, actor: 'bourne' });

        expect(stranger.status).toBe(404);
        expect(response.status).toBe(200);
        expect(response.body.data.gate.status).toBe('closed');
        expect((await feed(userId)).pop()).toMatchObject({ kind: 'closed', actor: 'bourne' });
    });
});

describe('POST /api/waiting/gates/:id/press', () => {
    test('green saves at once, closes the gate and logs green', async () => {
        const userId = await createTestUser(getConn());
        await putGate(userId, 'g1');

        const response = await press(userId, 'g1', { choice: 'green' });

        expect(response.status).toBe(200);
        expect(response.body.data.gate).toMatchObject({ status: 'closed', outcome: 'green', reason: null });
        expect((await feed(userId)).pop()).toMatchObject({ kind: 'green', actor: 'justin' });
    });

    test('hold keeps the gate open and a later press still works', async () => {
        const userId = await createTestUser(getConn());
        await putGate(userId, 'g1');

        const held = await press(userId, 'g1', { choice: 'hold' });
        const green = await press(userId, 'g1', { choice: 'green' });

        expect(held.body.data.gate).toMatchObject({ status: 'open', outcome: 'held' });
        expect(green.body.data.gate).toMatchObject({ status: 'closed', outcome: 'green' });
    });

    test('a held gate past its close time can still be pressed', async () => {
        const userId = await createTestUser(getConn());
        await putGate(userId, 'g1');
        await press(userId, 'g1', { choice: 'hold' });
        await setClosesAt(userId, 'g1', new Date(Date.now() - HOUR));

        const response = await press(userId, 'g1', { choice: 'green' });

        expect(response.status).toBe(200);
        expect(response.body.data.gate.outcome).toBe('green');
    });

    test('reject saves its reason; without one it is 400 and nothing changes', async () => {
        const userId = await createTestUser(getConn());
        await putGate(userId, 'g1');

        const bad = await press(userId, 'g1', { choice: 'reject' });
        const good = await press(userId, 'g1', { choice: 'reject', reason: 'Too costly' });

        expect(bad.status).toBe(400);
        expect(good.body.data.gate).toMatchObject({ status: 'closed', outcome: 'rejected', reason: 'Too costly' });
        expect((await feed(userId)).pop()).toMatchObject({ kind: 'rejected', reason: 'Too costly' });
    });

    test('409 gate_closed after the gate was closed', async () => {
        const userId = await createTestUser(getConn());
        await putGate(userId, 'g1');
        await call('post', userId, '/gates/g1/close', { body: {} });

        const response = await press(userId, 'g1', { choice: 'green' });

        expect(response.status).toBe(409);
        expect(response.body.error).toBe('gate_closed');
    });

    test('409 gate_closed past closes_at with no hold, and the press is not saved', async () => {
        const userId = await createTestUser(getConn());
        await putGate(userId, 'g1');
        await setClosesAt(userId, 'g1', new Date(Date.now() - HOUR));

        const response = await press(userId, 'g1', { choice: 'green' });

        expect(response.status).toBe(409);
        expect(response.body.error).toBe('gate_closed');
        expect((await feed(userId)).map((e) => e.kind)).not.toContain('green');
    });

    test('404 for an unknown gate and another owner gate; 400 for a bad choice', async () => {
        const userId = await createTestUser(getConn());
        const otherId = await createTestUser(getConn());
        await putGate(otherId, 'g1');

        expect((await press(userId, 'g1', { choice: 'green' })).status).toBe(404);
        expect((await press(otherId, 'g1', { choice: 'maybe' })).status).toBe(400);
    });
});

describe('assumed gates', () => {
    test('a gate past close with no answer reads back assumed at closesAt, with an assumed event', async () => {
        const userId = await createTestUser(getConn());
        await putGate(userId, 'g1');
        const closesAt = new Date(Date.now() - HOUR);
        await setClosesAt(userId, 'g1', closesAt);

        const { data } = (await call('get', userId, '/')).body;
        const events = await feed(userId);

        expect(data.gates).toEqual([]);
        expect(events.map((e) => e.kind)).toEqual(['opened', 'assumed']);
        const read = (await gatesRepo.findGate(getConn(), userId, 'g1'));
        expect(read).toMatchObject({ status: 'closed', outcome: 'assumed' });
        expect(read.outcome_at).toBe(read.closes_at);
        expect(read.outcome_at).toBe(closesAt.toISOString());
    });
});
