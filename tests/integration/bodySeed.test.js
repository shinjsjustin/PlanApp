'use strict';

const request = require('supertest');

const app = require('../../src/server');
const cardsRepo = require('../../src/db/repositories/bodyCardsRepo');
const { useTransaction, createTestUser } = require('../helpers/db');
const { authHeaderFor } = require('../helpers/auth');

const getConn = useTransaction();

const as = (userId) => ({ Authorization: authHeaderFor(userId) });

const seed = (userId) => request(app).post('/api/body/seed').set(as(userId));

const STARTER_NAMES = ['Farmer walk', 'Push-up', 'Row', 'Squat', 'Overhead press', 'Calf raise'];

const setup = async () => {
    const conn = getConn();
    const ownerId = await createTestUser(conn);
    return { conn, ownerId };
};

describe('POST /api/body/seed', () => {
    test('creates every starter card once', async () => {
        const { conn, ownerId } = await setup();

        const first = await seed(ownerId);
        const second = await seed(ownerId);

        expect(first.status).toBe(200);
        expect(first.body.data.created.map((c) => c.name)).toEqual(STARTER_NAMES);
        expect(first.body.data.created[1]).toMatchObject({
            measure: 'reps',
            main: ['chest', 'triceps'],
            secondary: ['front-shoulders', 'abs'],
        });
        expect(first.body.data.skipped).toEqual([]);
        expect(second.body.data).toEqual({ created: [], skipped: STARTER_NAMES });
        expect(await cardsRepo.listByOwner(conn, ownerId)).toHaveLength(6);
    });

    test('adds nothing after a starter card was renamed or archived', async () => {
        const { conn, ownerId } = await setup();
        const { body } = await seed(ownerId);
        const [walk, pushUp] = body.data.created;
        await cardsRepo.update(conn, walk.id, { name: 'Suitcase carry' });
        await cardsRepo.setArchived(conn, pushUp.id, true);

        const again = await seed(ownerId);

        expect(again.body.data.created).toEqual([]);
        expect(await cardsRepo.listByOwner(conn, ownerId)).toHaveLength(6);
    });

    test('skips names the caller already uses, whatever the case, archived included', async () => {
        const { conn, ownerId } = await setup();
        const otherId = await createTestUser(conn);
        const mine = { measure: 'reps', main: ['abs'], secondary: [] };
        await cardsRepo.create(conn, { ownerId, name: 'ROW', ...mine });
        const squat = await cardsRepo.create(conn, { ownerId, name: 'squat', ...mine });
        await cardsRepo.setArchived(conn, squat.id, true);
        await cardsRepo.create(conn, { ownerId: otherId, name: 'Push-up', ...mine });

        const response = await seed(ownerId);

        expect(response.body.data.skipped).toEqual(['Row', 'Squat']);
        expect(response.body.data.created.map((c) => c.name)).toEqual([
            'Farmer walk', 'Push-up', 'Overhead press', 'Calf raise',
        ]);
    });
});
