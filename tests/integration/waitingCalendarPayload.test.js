'use strict';

const request = require('supertest');

const app = require('../../src/server');
const { useTransaction, createTestUser } = require('../helpers/db');
const { authHeaderFor } = require('../helpers/auth');

const getConn = useTransaction();

const as = (userId) => ({ Authorization: authHeaderFor(userId) });

// The exact GET useCalendarReminders sends: api.get('/waiting') on the /api base, no body.
describe('GET /api/waiting with the calendar hook request', () => {
    test('a dated justin card comes back with id, title, dueDate and dueTime', async () => {
        const userId = await createTestUser(getConn());
        const created = await request(app)
            .post('/api/waiting/cards')
            .set(as(userId))
            .send({ title: 'Call dad', dueDate: '2026-12-10', dueTime: '09:30' });

        const response = await request(app).get('/api/waiting').set(as(userId));

        expect(response.status).toBe(200);
        expect(response.body.data.cards).toEqual([
            expect.objectContaining({
                id: created.body.data.card.id,
                title: 'Call dad',
                owner: 'justin',
                dueDate: '2026-12-10',
                dueTime: '09:30',
            }),
        ]);
    });
});
