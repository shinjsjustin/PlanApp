'use strict';

const request = require('supertest');

const app = require('../../src/server');
const { useTransaction, createTestUser } = require('../helpers/db');
const { authHeaderFor } = require('../helpers/auth');

const getConn = useTransaction();

const post = (userId, path, body) =>
    request(app).post(`/api/waiting${path}`).set({ Authorization: authHeaderFor(userId) }).send(body);

const names = (card) => card.tags.map((tag) => tag.name).sort();

// The exact bodies the page sends through useWaiting.create and addTag.
describe('POST /api/waiting/cards with the client payloads', () => {
    test('create with date, time and tags returns a justin card', async () => {
        const userId = await createTestUser(getConn());

        const response = await post(userId, '/cards', {
            title: 'Call Sam',
            dueDate: '2026-12-09',
            dueTime: '09:30',
            tags: ['home', 'calls'],
        });

        expect(response.status).toBe(201);
        expect(response.body.data.card).toMatchObject({ title: 'Call Sam', owner: 'justin', dueDate: '2026-12-09', dueTime: '09:30' });
        expect(names(response.body.data.card)).toEqual(['calls', 'home']);
    });

    test('create with only a title returns an undated untagged justin card', async () => {
        const userId = await createTestUser(getConn());

        const response = await post(userId, '/cards', { title: 'Loose end' });

        expect(response.status).toBe(201);
        expect(response.body.data.card).toMatchObject({ owner: 'justin', dueDate: null, dueTime: null, tags: [] });
    });

    test('addTag with { name } tags the created card', async () => {
        const userId = await createTestUser(getConn());
        const created = await post(userId, '/cards', { title: 'Call Sam', tags: ['home'] });

        const response = await post(userId, `/cards/${created.body.data.card.id}/tags`, { name: 'urgent' });

        expect(response.status).toBe(201);
        expect(response.body.data.card.owner).toBe('justin');
        expect(names(response.body.data.card)).toEqual(['home', 'urgent']);
    });
});
