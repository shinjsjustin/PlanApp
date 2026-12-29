'use strict';

const request = require('supertest');

const app = require('../../src/server');
const cardsRepo = require('../../src/db/repositories/bodyCardsRepo');
const entriesRepo = require('../../src/db/repositories/bodyEntriesRepo');
const { useTransaction, createTestUser } = require('../helpers/db');
const { authHeaderFor } = require('../helpers/auth');

const getConn = useTransaction();

const NOW = new Date('2026-10-31T12:00:00Z');

// Only the clock is faked: MySQL and supertest still need real timers.
beforeAll(() => {
    jest.useFakeTimers({
        now: NOW,
        doNotFake: [
            'nextTick', 'queueMicrotask', 'setImmediate', 'clearImmediate', 'setTimeout',
            'clearTimeout', 'setInterval', 'clearInterval', 'hrtime', 'performance',
        ],
    });
});

afterAll(() => {
    jest.useRealTimers();
});

const as = (userId) => ({ Authorization: authHeaderFor(userId), 'X-Time-Zone': 'UTC' });

const CARD = { name: 'Row', measure: 'reps', main: ['biceps'], secondary: ['forearms'] };

const mk = (conn, ownerId, extra = {}) => cardsRepo.create(conn, { ownerId, ...CARD, ...extra });

const log = (conn, cardId, doneOn) =>
    entriesRepo.create(conn, {
        cardId, doneOn, sets: 3, amount: 10, measure: 'reps', pounds: 25, actor: 'justin',
    });

const setup = async () => {
    const conn = getConn();
    const ownerId = await createTestUser(conn);
    return { conn, ownerId };
};

const overview = async (ownerId) => (await request(app).get('/api/body').set(as(ownerId))).body.data;

const areaOf = (data, key) => data.areas.find((a) => a.area === key);

describe('GET /api/body', () => {
    test('gives today, all 17 areas, and the caller’s active and archived cards by name', async () => {
        const { conn, ownerId } = await setup();
        const otherId = await createTestUser(conn);
        const squat = await mk(conn, ownerId, { name: 'Squat', main: ['quads'], secondary: [] });
        const row = await mk(conn, ownerId);
        const old = await mk(conn, ownerId, { name: 'Old', main: ['calves'], secondary: [] });
        await mk(conn, otherId, { name: 'Theirs', main: ['chest'] });
        await cardsRepo.setArchived(conn, old.id, true);
        await log(conn, row.id, '2026-10-25');

        const response = await request(app).get('/api/body').set(as(ownerId));

        expect(response.status).toBe(200);
        const { data } = response.body;
        expect(data.today).toBe('2026-10-31');
        expect(data.areas).toHaveLength(17);
        expect(areaOf(data, 'biceps')).toMatchObject({ name: 'Biceps', level: 0.5, daysSince: 6 });
        expect(areaOf(data, 'forearms')).toMatchObject({ level: 0.25, daysSince: 6 });
        expect(areaOf(data, 'chest')).toMatchObject({ level: 0, daysSince: null });
        expect(data.cards.map((c) => c.id)).toEqual([row.id, squat.id]);
        expect(data.cards[0]).toEqual({
            id: row.id,
            name: 'Row',
            measure: 'reps',
            main: ['biceps'],
            secondary: ['forearms'],
            archivedAt: null,
            daysSince: 6,
            last: { sets: 3, amount: 10, pounds: 25, doneOn: '2026-10-25' },
        });
        expect(data.archived.map((c) => c.id)).toEqual([old.id]);
        expect(data.archived[0].archivedAt).toEqual(expect.any(String));
    });

    test('today follows the X-Time-Zone header', async () => {
        const { ownerId } = await setup();

        const response = await request(app).get('/api/body').set(as(ownerId)).set('X-Time-Zone', 'Pacific/Kiritimati');

        expect(response.body.data.today).toBe('2026-11-01');
    });

    test('an archived card still lights its muscles', async () => {
        const { conn, ownerId } = await setup();
        const card = await mk(conn, ownerId);
        await log(conn, card.id, '2026-10-31');

        await request(app).post(`/api/body/cards/${card.id}/archive`).set(as(ownerId));
        const data = await overview(ownerId);

        expect(data.cards).toEqual([]);
        expect(areaOf(data, 'biceps')).toMatchObject({ level: 1, daysSince: 0 });
    });

    test('changing a card’s muscles relights the body from old entries', async () => {
        const { conn, ownerId } = await setup();
        const card = await mk(conn, ownerId);
        await log(conn, card.id, '2026-10-30');

        await request(app)
            .patch(`/api/body/cards/${card.id}`)
            .set(as(ownerId))
            .send({ main: ['chest'], secondary: [] });
        const data = await overview(ownerId);

        expect(areaOf(data, 'chest')).toMatchObject({ level: 1, daysSince: 1 });
        expect(areaOf(data, 'biceps')).toMatchObject({ level: 0, daysSince: null });
        expect(areaOf(data, 'forearms')).toMatchObject({ level: 0, daysSince: null });
    });
});

describe('card routes', () => {
    test('POST creates a card and GET reads it back', async () => {
        const { ownerId } = await setup();

        const created = await request(app).post('/api/body/cards').set(as(ownerId)).send(CARD);
        const read = await request(app).get(`/api/body/cards/${created.body.data.id}`).set(as(ownerId));

        expect(created.status).toBe(201);
        expect(created.body.data).toMatchObject({ ...CARD, archivedAt: null, daysSince: null, last: null });
        expect(read.status).toBe(200);
        expect(read.body.data).toEqual(created.body.data);
    });

    test('PATCH renames a card and keeps its muscles', async () => {
        const { conn, ownerId } = await setup();
        const card = await mk(conn, ownerId);

        const response = await request(app)
            .patch(`/api/body/cards/${card.id}`)
            .set(as(ownerId))
            .send({ name: 'Cable row' });

        expect(response.status).toBe(200);
        expect(response.body.data).toMatchObject({ ...CARD, name: 'Cable row' });
    });

    test('archive then restore moves a card out and back', async () => {
        const { conn, ownerId } = await setup();
        const card = await mk(conn, ownerId);

        const archived = await request(app).post(`/api/body/cards/${card.id}/archive`).set(as(ownerId));
        const restored = await request(app).post(`/api/body/cards/${card.id}/restore`).set(as(ownerId));

        expect(archived.status).toBe(200);
        expect(archived.body.data.archivedAt).toEqual(expect.any(String));
        expect(restored.status).toBe(200);
        expect(restored.body.data.archivedAt).toBeNull();
    });

    test.each([
        ['an unknown area', { main: ['neck'], secondary: [] }],
        ['an area listed twice', { main: ['biceps'], secondary: ['biceps'] }],
        ['no main muscle', { main: [], secondary: ['abs'] }],
        ['a bad measure', { measure: 'miles' }],
    ])('answers 400 for %s on create and on change', async (_label, change) => {
        const { conn, ownerId } = await setup();
        const card = await mk(conn, ownerId);

        const created = await request(app)
            .post('/api/body/cards')
            .set(as(ownerId))
            .send({ ...CARD, name: 'Other', ...change });
        const patched = await request(app).patch(`/api/body/cards/${card.id}`).set(as(ownerId)).send(change);

        expect(created.status).toBe(400);
        expect(patched.status).toBe(400);
    });

    test('answers 409 for a used name, archived included, on create and on rename', async () => {
        const { conn, ownerId } = await setup();
        const used = await mk(conn, ownerId);
        await cardsRepo.setArchived(conn, used.id, true);
        const other = await mk(conn, ownerId, { name: 'Curl' });

        const created = await request(app).post('/api/body/cards').set(as(ownerId)).send({ ...CARD, name: 'ROW' });
        const renamed = await request(app).patch(`/api/body/cards/${other.id}`).set(as(ownerId)).send({ name: 'Row' });

        expect(created.status).toBe(409);
        expect(renamed.status).toBe(409);
    });

    test('answers 404 for a card that does not exist', async () => {
        const { ownerId } = await setup();

        const response = await request(app).get('/api/body/cards/999999999').set(as(ownerId));

        expect(response.status).toBe(404);
    });
});
