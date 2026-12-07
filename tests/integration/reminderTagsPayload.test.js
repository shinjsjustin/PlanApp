'use strict';

const request = require('supertest');

const app = require('../../src/server');
const remindersRepo = require('../../src/db/repositories/remindersRepo');
const { useTransaction, createTestUser } = require('../helpers/db');
const { authHeaderFor } = require('../helpers/auth');

const getConn = useTransaction();

// The exact requests useReminders.addTag and removeTag send.
describe('reminder tags with the hook payloads', () => {
    test('add " Errands ", see it on GET, remove it by id, see none', async () => {
        const userId = await createTestUser(getConn());
        const { id } = await remindersRepo.create(getConn(), { ownerId: userId, title: 'Call', timeZone: 'America/Chicago' });
        const headers = { Authorization: authHeaderFor(userId) };
        const list = async () => {
            const res = await request(app).get('/api/reminders').set(headers);
            return res.body.data.reminders.find((r) => r.id === id);
        };

        const added = await request(app).post(`/api/reminders/${id}/tags`).set(headers).send({ name: ' Errands ' });
        expect(added.status).toBeLessThan(300);
        const afterAdd = await list();
        expect(afterAdd.tags).toEqual([expect.objectContaining({ name: 'Errands' })]);

        const removed = await request(app).delete(`/api/reminders/${id}/tags/${afterAdd.tags[0].id}`).set(headers);
        expect(removed.status).toBe(200);
        expect((await list()).tags).toEqual([]);
    });
});
