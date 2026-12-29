'use strict';

// The exact requests useBody and useBodyEntries send, to the real handlers as
// Justin, with the X-Time-Zone header: GET with no body; POST seed, archive and
// restore with no body; POST and PATCH cards {name, measure, main, secondary};
// POST entries {sets, amount, pounds} or {sets, amount, pounds, on}; PATCH entries
// {sets, amount, pounds, on}; DELETE entries with no body. pounds is a number or null.

const request = require('supertest');

const app = require('../../src/server');
const { addDays, localToday } = require('../../src/lib/localDate');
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

const CARD = { name: 'Cable row', measure: 'reps', main: ['upper-back'], secondary: ['biceps'] };

const getBody = async (headers) => (await request(app).get('/api/body').set(headers)).body.data;
const areaIn = (body, key) => body.areas.find((area) => area.area === key);
const createCard = (headers) => request(app).post('/api/body/cards').set(headers).send(CARD);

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

    test('card create, edit, archive and restore are accepted and show in GET', async () => {
        const headers = await signIn();
        const edited = { name: 'Seated row', measure: 'seconds', main: ['lower-back'], secondary: [] };

        const created = await createCard(headers);
        const cardPath = `/api/body/cards/${created.body.data.id}`;
        const afterCreate = await getBody(headers);
        const patched = await request(app).patch(cardPath).set(headers).send(edited);
        const afterEdit = await getBody(headers);
        const archived = await request(app).post(`${cardPath}/archive`).set(headers);
        const afterArchive = await getBody(headers);
        const restored = await request(app).post(`${cardPath}/restore`).set(headers);
        const afterRestore = await getBody(headers);

        expect([created.status, patched.status, archived.status, restored.status]).toEqual([201, 200, 200, 200]);
        expect(afterCreate.cards).toMatchObject([CARD]);
        expect(afterEdit.cards).toMatchObject([edited]);
        expect(afterArchive.cards).toEqual([]);
        expect(afterArchive.archived).toMatchObject([edited]);
        expect(afterRestore.cards).toMatchObject([{ ...edited, archivedAt: null }]);
        expect(afterRestore.archived).toEqual([]);
    });

    test('an entry added for an earlier day, edited, then deleted moves level, daysSince and last', async () => {
        const headers = await signIn();
        const today = localToday(ZONE);
        const cardId = (await createCard(headers)).body.data.id;
        const entries = `/api/body/cards/${cardId}/entries`;
        const snapshot = async () => {
            const body = await getBody(headers);
            const { level, daysSince } = areaIn(body, 'upper-back');
            return { level, daysSince, last: body.cards[0].last };
        };

        const added = await request(app)
            .post(entries)
            .set(headers)
            .send({ sets: 3, amount: 10, pounds: 25, on: addDays(today, -6) });
        const afterAdd = await snapshot();
        const entryPath = `${entries}/${added.body.data.entry.id}`;
        const patched = await request(app)
            .patch(entryPath)
            .set(headers)
            .send({ sets: 4, amount: 8, pounds: null, on: addDays(today, -4) });
        const afterEdit = await snapshot();
        const deleted = await request(app).delete(entryPath).set(headers);
        const afterDelete = await snapshot();

        expect([added.status, patched.status, deleted.status]).toEqual([201, 200, 200]);
        expect(afterAdd).toEqual({
            level: 0.5,
            daysSince: 6,
            last: { sets: 3, amount: 10, pounds: 25, doneOn: addDays(today, -6) },
        });
        expect(afterEdit).toEqual({
            level: 0.75,
            daysSince: 4,
            last: { sets: 4, amount: 8, pounds: null, doneOn: addDays(today, -4) },
        });
        expect(afterDelete).toEqual({ level: 0, daysSince: null, last: null });
    });

    test('an archived card refuses new entries, but its entry can be edited and still lights', async () => {
        const headers = await signIn();
        const today = localToday(ZONE);
        const cardId = (await createCard(headers)).body.data.id;
        const entries = `/api/body/cards/${cardId}/entries`;
        const added = await request(app)
            .post(entries)
            .set(headers)
            .send({ sets: 3, amount: 10, pounds: null, on: addDays(today, -6) });
        await request(app).post(`/api/body/cards/${cardId}/archive`).set(headers);

        const refused = await request(app)
            .post(entries)
            .set(headers)
            .send({ sets: 3, amount: 10, pounds: null, on: today });
        const patched = await request(app)
            .patch(`${entries}/${added.body.data.entry.id}`)
            .set(headers)
            .send({ sets: 3, amount: 12, pounds: 30, on: today });
        const after = await getBody(headers);

        expect(refused.status).toBe(409);
        expect(patched.status).toBe(200);
        expect(areaIn(after, 'upper-back')).toMatchObject({ level: 1, daysSince: 0 });
        expect(areaIn(after, 'biceps')).toMatchObject({ level: 0.5, daysSince: 0 });
        expect(after.archived).toMatchObject([
            { id: cardId, last: { sets: 3, amount: 12, pounds: 30, doneOn: today } },
        ]);
    });
});
