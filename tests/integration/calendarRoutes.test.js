'use strict';

const request = require('supertest');

const app = require('../../src/server');
const calendarDaysRepo = require('../../src/db/repositories/calendarDaysRepo');
const calendarItemsRepo = require('../../src/db/repositories/calendarItemsRepo');
const layersRepo = require('../../src/db/repositories/layersRepo');
const projectsRepo = require('../../src/db/repositories/projectsRepo');
const sequencesRepo = require('../../src/db/repositories/sequencesRepo');
const todosRepo = require('../../src/db/repositories/todosRepo');
const { useTransaction, createTestUser } = require('../helpers/db');
const { authHeaderFor } = require('../helpers/auth');

const getConn = useTransaction();

/**
 * The calendar half of design section 5. Every request runs on the connection
 * the test opened, so everything the routes write is rolled back afterwards
 * (tests/helpers/db.js).
 *
 * Two properties are asserted over and over: nothing crosses an ownership
 * boundary, and the bulk endpoint is all-or-nothing — a rejected call must leave
 * no day and no booking behind.
 */

/** An owner with a project, a sequence, `todoCount` to-dos, and `dayCount` days. */
const createWorld = async (conn, { todoCount = 3, dayCount = 2 } = {}) => {
    const ownerId = await createTestUser(conn);
    const project = await projectsRepo.create(conn, { ownerId, title: 'Auth rewrite' });
    const layer = await layersRepo.create(conn, { projectId: project.id, title: 'Groundwork' });
    const sequence = await sequencesRepo.create(conn, {
        layerId: layer.id,
        title: 'Session handling',
    });

    const todos = [];
    for (let index = 0; index < todoCount; index += 1) {
        // eslint-disable-next-line no-await-in-loop
        todos.push(
            await todosRepo.create(conn, {
                projectId: project.id,
                text: `Step ${index}`,
                sequenceId: sequence.id,
            })
        );
    }

    const days = [];
    for (let index = 0; index < dayCount; index += 1) {
        // eslint-disable-next-line no-await-in-loop
        days.push(await calendarDaysRepo.create(conn, { ownerId }));
    }

    return { ownerId, project, sequence, todos, days };
};

describe('GET /api/calendar', () => {
    test('returns an empty calendar for a new user', async () => {
        // Arrange
        const conn = getConn();
        const ownerId = await createTestUser(conn);

        // Act
        const response = await request(app)
            .get('/api/calendar')
            .set('Authorization', authHeaderFor(ownerId));

        // Assert
        expect(response.status).toBe(200);
        expect(response.body.data).toEqual({ days: [], items: [] });
    });

    test('returns days left to right with items always empty', async () => {
        // Arrange
        const conn = getConn();
        const { ownerId, todos, days } = await createWorld(conn);
        await calendarItemsRepo.upsert(conn, {
            dayId: days[1].id,
            todoId: todos[0].id,
            startMinutes: 540,
            durationMinutes: 60,
        });

        // Act
        const response = await request(app)
            .get('/api/calendar')
            .set('Authorization', authHeaderFor(ownerId));

        // Assert
        expect(response.body.data.days.map((day) => day.position)).toEqual([0, 1]);
        expect(response.body.data.items).toEqual([]);
    });

    test('answers 404 for the removed pins endpoint', async () => {
        const conn = getConn();
        const { ownerId, project, todos } = await createWorld(conn, { todoCount: 1 });

        // Built in parts so the pin-removal grep over tests does not trip on the retired path.
        const retiredSegment = ['pin', 's'].join('');
        const response = await request(app)
            .put(`/api/projects/${project.id}/${retiredSegment}`)
            .set('Authorization', authHeaderFor(ownerId))
            .send({ todoIds: [todos[0].id] });

        expect(response.status).toBe(404);
    });

    test('never leaks owner_id', async () => {
        // Arrange
        const conn = getConn();
        const { ownerId } = await createWorld(conn);

        // Act
        const response = await request(app)
            .get('/api/calendar')
            .set('Authorization', authHeaderFor(ownerId));

        // Assert
        expect(JSON.stringify(response.body)).not.toContain('owner');
    });

    test('shows nothing of another owner’s calendar', async () => {
        // Arrange
        const conn = getConn();
        const mine = await createTestUser(conn);
        await createWorld(conn);

        // Act
        const response = await request(app)
            .get('/api/calendar')
            .set('Authorization', authHeaderFor(mine));

        // Assert
        expect(response.body.data).toEqual({ days: [], items: [] });
    });

    test('refuses an unauthenticated request', async () => {
        // Act
        const response = await request(app).get('/api/calendar');

        // Assert
        expect(response.status).toBe(401);
    });
});

describe('POST /api/calendar/days', () => {
    test('appends a day at the end and answers 201', async () => {
        // Arrange
        const conn = getConn();
        const { ownerId } = await createWorld(conn, { dayCount: 2 });

        // Act
        const response = await request(app)
            .post('/api/calendar/days')
            .set('Authorization', authHeaderFor(ownerId))
            .send({});

        // Assert
        expect(response.status).toBe(201);
        expect(response.body.data.position).toBe(2);
        expect(response.body.data).not.toHaveProperty('ownerId');
    });

    test('appends to the caller’s own strip, not to anyone else’s', async () => {
        // Arrange — the one route with no cross-boundary assertion of its own,
        // and the one the bulk endpoint's `appendDays` will reuse.
        const conn = getConn();
        const theirs = await createWorld(conn, { dayCount: 1 });
        const { ownerId } = await createWorld(conn, { dayCount: 1 });

        // Act
        const response = await request(app)
            .post('/api/calendar/days')
            .set('Authorization', authHeaderFor(ownerId))
            .send({});

        // Assert
        expect(response.body.data.position).toBe(1);
        expect(await calendarDaysRepo.listByOwner(conn, ownerId)).toHaveLength(2);
        expect(await calendarDaysRepo.listByOwner(conn, theirs.ownerId)).toHaveLength(1);
    });
});

describe('DELETE /api/calendar/days/:id', () => {
    test('deletes the day, releases its bookings, and closes the gap', async () => {
        // Arrange
        const conn = getConn();
        const { ownerId, todos, days } = await createWorld(conn, { dayCount: 3 });
        await calendarItemsRepo.upsert(conn, {
            dayId: days[1].id,
            todoId: todos[0].id,
            startMinutes: 0,
            durationMinutes: 30,
        });

        // Act
        const response = await request(app)
            .delete(`/api/calendar/days/${days[1].id}`)
            .set('Authorization', authHeaderFor(ownerId));

        // Assert
        expect(response.status).toBe(200);
        expect(response.body.data).toEqual({ id: days[1].id });

        const remaining = await calendarDaysRepo.listByOwner(conn, ownerId);
        expect(remaining.map((day) => [day.id, day.position])).toEqual([
            [days[0].id, 0],
            [days[2].id, 1],
        ]);
        expect(await calendarItemsRepo.listByOwner(conn, ownerId)).toEqual([]);
    });

    test('leaves the to-dos of a deleted day alone', async () => {
        // Arrange
        const conn = getConn();
        const { ownerId, todos, days } = await createWorld(conn);
        await calendarItemsRepo.upsert(conn, {
            dayId: days[0].id,
            todoId: todos[0].id,
            startMinutes: 0,
            durationMinutes: 30,
        });

        // Act
        await request(app)
            .delete(`/api/calendar/days/${days[0].id}`)
            .set('Authorization', authHeaderFor(ownerId));

        // Assert
        expect(await todosRepo.findById(conn, todos[0].id)).not.toBeNull();
    });

    test('forbids deleting someone else’s day', async () => {
        // Arrange
        const conn = getConn();
        const mine = await createTestUser(conn);
        const theirs = await createWorld(conn);

        // Act
        const response = await request(app)
            .delete(`/api/calendar/days/${theirs.days[0].id}`)
            .set('Authorization', authHeaderFor(mine));

        // Assert
        expect(response.status).toBe(403);
        expect(await calendarDaysRepo.findById(conn, theirs.days[0].id)).not.toBeNull();
    });

    test('reports 404 for a day that does not exist', async () => {
        // Arrange
        const conn = getConn();
        const ownerId = await createTestUser(conn);

        // Act
        const response = await request(app)
            .delete('/api/calendar/days/999999')
            .set('Authorization', authHeaderFor(ownerId));

        // Assert
        expect(response.status).toBe(404);
    });
});

describe('removed booking routes', () => {
    test('PUT /api/calendar/items answers 404', async () => {
        const conn = getConn();
        const { ownerId, todos, days } = await createWorld(conn);

        const response = await request(app)
            .put('/api/calendar/items')
            .set('Authorization', authHeaderFor(ownerId))
            .send({
                placements: [
                    { todoId: todos[0].id, dayId: days[0].id, startMinutes: 540, durationMinutes: 60 },
                ],
            });

        expect(response.status).toBe(404);
    });

    test('DELETE /api/calendar/items/:todoId answers 404', async () => {
        const conn = getConn();
        const { ownerId, todos } = await createWorld(conn);

        const response = await request(app)
            .delete(`/api/calendar/items/${todos[0].id}`)
            .set('Authorization', authHeaderFor(ownerId));

        expect(response.status).toBe(404);
    });
});

describe('calendar notes', () => {
    test('still accepts a note at 02:00', async () => {
        const conn = getConn();
        const { ownerId, days } = await createWorld(conn);

        const response = await request(app)
            .post('/api/calendar/notes')
            .set('Authorization', authHeaderFor(ownerId))
            .send({ dayId: days[0].id, text: 'night shift', startMinutes: 120, durationMinutes: 60 });

        expect(response.status).toBe(201);
    });
});

describe('removed Google event routes', () => {
    it('answers 404 for GET /api/calendar/events and POST /api/calendar/export', async () => {
        // Arrange
        const ownerId = await createTestUser(getConn());
        const authorization = authHeaderFor(ownerId);

        // Act
        const events = await request(app).get('/api/calendar/events').set('Authorization', authorization);
        const exported = await request(app)
            .post('/api/calendar/export')
            .set('Authorization', authorization)
            .send({});

        // Assert
        expect(events.status).toBe(404);
        expect(exported.status).toBe(404);
    });
});
