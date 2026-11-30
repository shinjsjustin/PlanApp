'use strict';

const request = require('supertest');

const app = require('../../src/server');
const { useTransaction, createTestUser } = require('../helpers/db');
const { authHeaderFor } = require('../helpers/auth');

const getConn = useTransaction();

const as = (userId) => ({ Authorization: authHeaderFor(userId) });
const post = (userId, path, body) => request(app).post(`/api/waiting${path}`).set(as(userId)).send(body);
const put = (userId, path, body) => request(app).put(`/api/waiting${path}`).set(as(userId)).send(body);

const seedCard = (userId) => put(userId, '/cards/venue', { title: 'Pick a venue', weight: 'week' });
const seedGate = (userId, id) =>
    put(userId, `/gates/${id}`, { title: 'Plan the trip', kind: 'plan', ahead: 'Book flights', ifNothing: 'Keep the dates' });

// The exact bodies the page sends through useWaiting.
describe('POST /api/waiting with the page payloads', () => {
    test('press green closes the gate', async () => {
        const userId = await createTestUser(getConn());
        await seedGate(userId, 'g1');

        const response = await post(userId, '/gates/g1/press', { choice: 'green' });

        expect(response.status).toBe(200);
        expect(response.body.data.gate).toMatchObject({ status: 'closed', outcome: 'green' });
    });

    test('press hold keeps the gate open as held', async () => {
        const userId = await createTestUser(getConn());
        await seedGate(userId, 'g1');

        const response = await post(userId, '/gates/g1/press', { choice: 'hold' });

        expect(response.status).toBe(200);
        expect(response.body.data.gate).toMatchObject({ status: 'open', outcome: 'held' });
    });

    test('press reject with a reason closes the gate as rejected', async () => {
        const userId = await createTestUser(getConn());
        await seedGate(userId, 'g1');

        const response = await post(userId, '/gates/g1/press', { choice: 'reject', reason: 'Too costly' });

        expect(response.status).toBe(200);
        expect(response.body.data.gate).toMatchObject({ status: 'closed', outcome: 'rejected', reason: 'Too costly' });
    });

    test('done with an empty body puts a Done line in the tray', async () => {
        const userId = await createTestUser(getConn());
        await seedCard(userId);

        const response = await post(userId, '/cards/venue/done', {});

        expect(response.status).toBe(200);
        expect(response.body.data.trayLine).toMatchObject({ cardId: 'venue', kind: 'done' });
    });

    test('reply with text puts a Reply line in the tray', async () => {
        const userId = await createTestUser(getConn());
        await seedCard(userId);

        const response = await post(userId, '/cards/venue/reply', { text: 'Yes please' });

        expect(response.status).toBe(200);
        expect(response.body.data.trayLine).toMatchObject({ cardId: 'venue', kind: 'reply', replyText: 'Yes please' });
    });

    test('later with until hides the card until then', async () => {
        const userId = await createTestUser(getConn());
        await seedCard(userId);
        const until = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

        const response = await post(userId, '/cards/venue/later', { until });

        expect(response.status).toBe(200);
        expect(response.body.data.card.snoozedUntil).toBe(until);
    });

    test('a press after close gives 409 gate_closed', async () => {
        const userId = await createTestUser(getConn());
        await seedGate(userId, 'g1');
        await post(userId, '/gates/g1/close', {});

        const response = await post(userId, '/gates/g1/press', { choice: 'green' });

        expect(response.status).toBe(409);
        expect(response.body.error).toBe('gate_closed');
    });
});
