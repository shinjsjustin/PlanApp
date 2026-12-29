'use strict';

const request = require('supertest');

const app = require('../../src/server');
const cardsRepo = require('../../src/db/repositories/bodyCardsRepo');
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

const setup = async () => {
    const conn = getConn();
    const ownerId = await createTestUser(conn);
    const card = await cardsRepo.create(conn, { ownerId, ...CARD });
    return { conn, ownerId, card, url: `/api/body/cards/${card.id}/entries` };
};

const postEntry = (ownerId, url, body = {}) =>
    request(app).post(url).set(as(ownerId)).send({ sets: 3, amount: 10, ...body });

// What GET /api/body says about the card and the muscle it mainly works.
const lit = async (ownerId) => {
    const { data } = (await request(app).get('/api/body').set(as(ownerId))).body;
    const { level, daysSince } = data.areas.find((a) => a.area === 'biceps');
    const [card] = data.cards;
    return { level, daysSince, cardDaysSince: card.daysSince, last: card.last };
};

const NEVER = { level: 0, daysSince: null, cardDaysSince: null, last: null };

describe('entries light the body', () => {
    test('logging today returns the entry and card, and lights the muscle', async () => {
        const { ownerId, card, url } = await setup();
        expect(await lit(ownerId)).toEqual(NEVER);

        const response = await postEntry(ownerId, url, { pounds: 25.5 });

        expect(response.status).toBe(201);
        expect(response.body.data.entry).toEqual({
            id: expect.any(Number),
            cardId: card.id,
            cardName: 'Row',
            doneOn: '2026-10-31',
            sets: 3,
            amount: 10,
            measure: 'reps',
            pounds: 25.5,
            actor: 'justin',
        });
        expect(response.body.data.card).toMatchObject({ id: card.id, daysSince: 0 });
        expect(await lit(ownerId)).toEqual({
            level: 1,
            daysSince: 0,
            cardDaysSince: 0,
            last: { sets: 3, amount: 10, pounds: 25.5, doneOn: '2026-10-31' },
        });
    });

    test('back-dating lights the muscle as of that day', async () => {
        const { ownerId, url } = await setup();

        await postEntry(ownerId, url, { on: '2026-10-25' });

        expect(await lit(ownerId)).toEqual({
            level: 0.5,
            daysSince: 6,
            cardDaysSince: 6,
            last: { sets: 3, amount: 10, pounds: null, doneOn: '2026-10-25' },
        });
    });

    test('editing an entry relights the muscle and keeps the original actor', async () => {
        const { ownerId, url } = await setup();
        const created = await postEntry(ownerId, url, { pounds: 20 }).set('X-Actor', 'bourne');

        const response = await request(app)
            .patch(`${url}/${created.body.data.entry.id}`)
            .set(as(ownerId))
            .send({ on: '2026-10-25', sets: 4, amount: 12, pounds: null });

        expect(response.status).toBe(200);
        expect(response.body.data.entry).toMatchObject({
            doneOn: '2026-10-25', sets: 4, amount: 12, pounds: null, actor: 'bourne', cardName: 'Row',
        });
        expect(response.body.data.card.daysSince).toBe(6);
        expect(await lit(ownerId)).toEqual({
            level: 0.5,
            daysSince: 6,
            cardDaysSince: 6,
            last: { sets: 4, amount: 12, pounds: null, doneOn: '2026-10-25' },
        });
    });

    test('deleting the only entry greys the muscle again', async () => {
        const { ownerId, url } = await setup();
        const { id } = (await postEntry(ownerId, url)).body.data.entry;

        const response = await request(app).delete(`${url}/${id}`).set(as(ownerId));

        expect(response.status).toBe(200);
        expect(response.body.data).toMatchObject({ id, card: { daysSince: null, last: null } });
        expect(await lit(ownerId)).toEqual(NEVER);
    });
});

describe('X-Actor', () => {
    test('records bourne, and justin when the header is absent', async () => {
        const { ownerId, url } = await setup();

        const byBourne = await postEntry(ownerId, url).set('X-Actor', 'bourne');
        const byDefault = await postEntry(ownerId, url);

        expect(byBourne.body.data.entry.actor).toBe('bourne');
        expect(byDefault.body.data.entry.actor).toBe('justin');
    });

    test('answers 400 for any other value and logs nothing', async () => {
        const { ownerId, url } = await setup();

        const response = await postEntry(ownerId, url).set('X-Actor', 'jacklin');

        expect(response.status).toBe(400);
        expect(await lit(ownerId)).toEqual(NEVER);
    });
});

describe('measure', () => {
    test('an entry keeps its measure after the card changes, and last ignores it', async () => {
        const { ownerId, card, url } = await setup();
        const { id } = (await postEntry(ownerId, url)).body.data.entry;

        await request(app).patch(`/api/body/cards/${card.id}`).set(as(ownerId)).send({ measure: 'seconds' });
        const edited = await request(app).patch(`${url}/${id}`).set(as(ownerId)).send({ sets: 5 });
        const list = await request(app).get(url).set(as(ownerId));

        expect(edited.body.data.entry.measure).toBe('reps');
        expect(list.body.data.entries[0].measure).toBe('reps');
        expect(await lit(ownerId)).toMatchObject({ daysSince: 0, cardDaysSince: 0, last: null });
    });

    test('PATCH refuses measure', async () => {
        const { ownerId, url } = await setup();
        const { id } = (await postEntry(ownerId, url)).body.data.entry;

        const response = await request(app).patch(`${url}/${id}`).set(as(ownerId)).send({ measure: 'feet' });

        expect(response.status).toBe(400);
    });
});

describe('refusals', () => {
    test('a future date is judged in the caller’s time zone, on log and on edit', async () => {
        const { ownerId, url } = await setup();
        const { id } = (await postEntry(ownerId, url)).body.data.entry;

        const logged = await postEntry(ownerId, url, { on: '2026-11-01' });
        const edited = await request(app).patch(`${url}/${id}`).set(as(ownerId)).send({ on: '2026-11-01' });
        const ahead = await postEntry(ownerId, url, { on: '2026-11-01' }).set('X-Time-Zone', 'Pacific/Kiritimati');

        expect(logged.status).toBe(400);
        expect(edited.status).toBe(400);
        expect(ahead.status).toBe(201);
    });

    test('on defaults to the caller’s today', async () => {
        const { ownerId, url } = await setup();

        const response = await postEntry(ownerId, url).set('X-Time-Zone', 'Pacific/Kiritimati');

        expect(response.body.data.entry.doneOn).toBe('2026-11-01');
    });

    test.each([
        ['no sets', { sets: undefined }],
        ['zero sets', { sets: 0 }],
        ['a fractional amount', { amount: 1.5 }],
        ['an amount too large to store', { amount: 4294967296 }],
        ['negative pounds', { pounds: -1 }],
        ['pounds over 9999.99', { pounds: 10000 }],
        ['a date that does not exist', { on: '2026-02-30' }],
        ['an actor in the body', { actor: 'bourne' }],
    ])('answers 400 for %s', async (_label, body) => {
        const { ownerId, url } = await setup();

        const response = await postEntry(ownerId, url, body);

        expect(response.status).toBe(400);
    });

    test('logging on an archived card gives 409, while its history stays editable', async () => {
        const { conn, ownerId, card, url } = await setup();
        const { id } = (await postEntry(ownerId, url)).body.data.entry;
        await cardsRepo.setArchived(conn, card.id, true);

        const logged = await postEntry(ownerId, url);
        const edited = await request(app).patch(`${url}/${id}`).set(as(ownerId)).send({ sets: 2 });
        const removed = await request(app).delete(`${url}/${id}`).set(as(ownerId));

        expect(logged.status).toBe(409);
        expect(edited.status).toBe(200);
        expect(removed.status).toBe(200);
    });

    test('answers 404 for an entry that belongs to another card', async () => {
        const { conn, ownerId, url } = await setup();
        const other = await cardsRepo.create(conn, { ownerId, ...CARD, name: 'Curl' });
        const { id } = (await postEntry(ownerId, url)).body.data.entry;
        const wrong = `/api/body/cards/${other.id}/entries/${id}`;

        const edited = await request(app).patch(wrong).set(as(ownerId)).send({ sets: 2 });
        const removed = await request(app).delete(wrong).set(as(ownerId));

        expect(edited.status).toBe(404);
        expect(removed.status).toBe(404);
    });
});

describe('listing', () => {
    test('GET /cards/:id/entries gives the card’s entries newest first', async () => {
        const { ownerId, url } = await setup();
        for (const on of ['2026-10-20', '2026-10-30', '2026-10-25']) await postEntry(ownerId, url, { on });

        const response = await request(app).get(url).set(as(ownerId));

        expect(response.status).toBe(200);
        expect(response.body.data.entries.map((e) => [e.doneOn, e.cardName])).toEqual([
            ['2026-10-30', 'Row'], ['2026-10-25', 'Row'], ['2026-10-20', 'Row'],
        ]);
    });

    test('GET /entries is inclusive, owner-only and keeps archived cards', async () => {
        const { conn, ownerId, card, url } = await setup();
        const otherId = await createTestUser(conn);
        const theirs = await cardsRepo.create(conn, { ownerId: otherId, ...CARD });
        for (const on of ['2026-10-19', '2026-10-20', '2026-10-25', '2026-10-26']) {
            await postEntry(ownerId, url, { on });
        }
        await postEntry(otherId, `/api/body/cards/${theirs.id}/entries`, { on: '2026-10-22' });
        await cardsRepo.setArchived(conn, card.id, true);

        const response = await request(app).get('/api/body/entries?from=2026-10-20&to=2026-10-25').set(as(ownerId));

        expect(response.status).toBe(200);
        expect(response.body.data.entries.map((e) => [e.doneOn, e.cardId, e.cardName])).toEqual([
            ['2026-10-25', card.id, 'Row'], ['2026-10-20', card.id, 'Row'],
        ]);
    });

    test.each([
        ['no range', ''],
        ['no to', '?from=2026-10-20'],
        ['no from', '?to=2026-10-20'],
        ['a malformed date', '?from=yesterday&to=2026-10-20'],
        ['an impossible date', '?from=2026-02-30&to=2026-10-20'],
        ['a reversed range', '?from=2026-10-21&to=2026-10-20'],
    ])('GET /entries answers 400 for %s', async (_label, query) => {
        const { ownerId } = await setup();

        const response = await request(app).get(`/api/body/entries${query}`).set(as(ownerId));

        expect(response.status).toBe(400);
    });
});
