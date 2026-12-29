'use strict';

// The exact requests useBody sends, to the real handlers as Justin, with the
// X-Time-Zone header: GET with no body, POST seed with no body, and
// POST entries {sets, amount, pounds} with pounds a number or null.

const request = require('supertest');

const app = require('../../src/server');
const { localToday } = require('../../src/lib/localDate');
const { useTransaction, createTestUser } = require('../helpers/db');
const { authHeaderFor } = require('../helpers/auth');

const ZONE = 'America/Los_Angeles';

const getConn = useTransaction();

const signIn = async () => ({
    Authorization: authHeaderFor(await createTestUser(getConn())),
    'X-Time-Zone': ZONE,
});

const seedCards = async (headers) => {
    const seeded = await request(app).post('/api/body/seed').set(headers);
    const listed = await request(app).get('/api/body').set(headers);
    const cardNamed = (name) => listed.body.data.cards.find((card) => card.name === name);

    return { seeded, listed, cardNamed };
};

describe('client payloads for Body', () => {
    test('GET, bodyless seed, and log with pounds as a number and as null are accepted', async () => {
        const headers = await signIn();

        const before = await request(app).get('/api/body').set(headers);
        const { seeded, cardNamed } = await seedCards(headers);
        const weighted = await request(app)
            .post(`/api/body/cards/${cardNamed('Row').id}/entries`)
            .set(headers)
            .send({ sets: 3, amount: 10, pounds: 25 });
        const unweighted = await request(app)
            .post(`/api/body/cards/${cardNamed('Calf raise').id}/entries`)
            .set(headers)
            .send({ sets: 2, amount: 15, pounds: null });

        expect(before.status).toBe(200);
        expect(before.body.data).toMatchObject({ today: localToday(ZONE), cards: [], archived: [] });
        expect(seeded.status).toBe(200);
        expect(seeded.body.data.created.length).toBeGreaterThan(0);
        expect(weighted.status).toBe(201);
        expect(weighted.body.data.entry).toMatchObject({ pounds: 25, actor: 'justin', doneOn: localToday(ZONE) });
        expect(unweighted.status).toBe(201);
        expect(unweighted.body.data.entry.pounds).toBeNull();
    });

    test('a logged card lights its main muscles to level 1 in the next GET', async () => {
        const headers = await signIn();
        const { listed, cardNamed } = await seedCards(headers);
        const row = cardNamed('Row');

        await request(app)
            .post(`/api/body/cards/${row.id}/entries`)
            .set(headers)
            .send({ sets: 3, amount: 10, pounds: null });
        const after = await request(app).get('/api/body').set(headers);

        const levelsIn = (response) =>
            row.main.map((key) => response.body.data.areas.find((area) => area.area === key).level);
        expect(row.main).toEqual(['upper-back', 'biceps']);
        expect(levelsIn(listed)).toEqual([0, 0]);
        expect(levelsIn(after)).toEqual([1, 1]);
    });
});
