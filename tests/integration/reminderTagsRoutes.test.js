'use strict';

const request = require('supertest');

const app = require('../../src/server');
const remindersRepo = require('../../src/db/repositories/remindersRepo');
const tagsRepo = require('../../src/db/repositories/reminderTagsRepo');
const { useTransaction, createTestUser } = require('../helpers/db');
const { authHeaderFor } = require('../helpers/auth');

const getConn = useTransaction();

const send = (method, userId, path, body) =>
    request(app)[method](path).set({ Authorization: authHeaderFor(userId) }).send(body);

const mk = (ownerId, fields = {}) =>
    remindersRepo.create(getConn(), { ownerId, title: 'Call', timeZone: 'America/Chicago', ...fields });

const tag = async (ownerId, reminderId, name) => {
    const { id } = await tagsRepo.findOrCreate(getConn(), ownerId, name);
    await tagsRepo.link(getConn(), reminderId, id);

    return id;
};

const tagCount = async (ownerId) => {
    const [rows] = await getConn().execute('SELECT COUNT(*) AS n FROM reminder_tags WHERE owner_id = ?', [ownerId]);

    return rows[0].n;
};

describe('POST /api/reminders/:id/tags', () => {
    test('trims the name, creates the tag and answers 201 with the reminder and its tags', async () => {
        const ownerId = await createTestUser(getConn());
        const { id } = await mk(ownerId);

        const response = await send('post', ownerId, `/api/reminders/${id}/tags`, { name: '  Errands ' });

        expect(response.status).toBe(201);
        expect(response.body.data).toMatchObject({ id, tags: [{ name: 'Errands' }] });
    });

    test('answers 200 without a duplicate when the reminder already has the tag in another case', async () => {
        const ownerId = await createTestUser(getConn());
        const { id } = await mk(ownerId);
        await tag(ownerId, id, 'Errands');

        const response = await send('post', ownerId, `/api/reminders/${id}/tags`, { name: 'ERRANDS' });

        expect(response.status).toBe(200);
        expect(response.body.data.tags).toHaveLength(1);
        expect(response.body.data.tags[0].name).toBe('Errands');
    });

    test('reuses the owner tag on a second reminder and answers 201', async () => {
        const ownerId = await createTestUser(getConn());
        const first = await mk(ownerId);
        const second = await mk(ownerId);
        await tag(ownerId, first.id, 'Errands');

        const response = await send('post', ownerId, `/api/reminders/${second.id}/tags`, { name: 'errands' });

        expect(response.status).toBe(201);
        expect(await tagCount(ownerId)).toBe(1);
    });

    test.each([
        ['blank', '   '],
        ['empty', ''],
        ['over 32 characters', 'x'.repeat(33)],
    ])('answers 400 for a name that is %s', async (_label, name) => {
        const ownerId = await createTestUser(getConn());
        const { id } = await mk(ownerId);

        expect((await send('post', ownerId, `/api/reminders/${id}/tags`, { name })).status).toBe(400);
    });

    test('answers 400 when name is missing', async () => {
        const ownerId = await createTestUser(getConn());
        const { id } = await mk(ownerId);

        expect((await send('post', ownerId, `/api/reminders/${id}/tags`, {})).status).toBe(400);
    });

    test('accepts a name of exactly 32 characters after trimming', async () => {
        const ownerId = await createTestUser(getConn());
        const { id } = await mk(ownerId);

        const response = await send('post', ownerId, `/api/reminders/${id}/tags`, { name: ` ${'x'.repeat(32)} ` });

        expect(response.status).toBe(201);
    });

    test("answers 403 for another user's reminder and creates no tag", async () => {
        const ownerId = await createTestUser(getConn());
        const otherId = await createTestUser(getConn());
        const { id } = await mk(ownerId);

        expect((await send('post', otherId, `/api/reminders/${id}/tags`, { name: 'Errands' })).status).toBe(403);
        expect(await tagCount(otherId)).toBe(0);
    });

    test('answers 404 for a reminder that does not exist', async () => {
        const ownerId = await createTestUser(getConn());

        expect((await send('post', ownerId, '/api/reminders/99999999/tags', { name: 'Errands' })).status).toBe(404);
    });
});

describe('DELETE /api/reminders/:id/tags/:tagId', () => {
    test('unlinks the tag, deletes it when unused and answers 200 with the reminder', async () => {
        const ownerId = await createTestUser(getConn());
        const { id } = await mk(ownerId);
        const tagId = await tag(ownerId, id, 'Errands');

        const response = await send('delete', ownerId, `/api/reminders/${id}/tags/${tagId}`);

        expect(response.status).toBe(200);
        expect(response.body.data).toMatchObject({ id, tags: [] });
        expect(await tagCount(ownerId)).toBe(0);
    });

    test('keeps the tag when another reminder still uses it', async () => {
        const ownerId = await createTestUser(getConn());
        const first = await mk(ownerId);
        const second = await mk(ownerId);
        const tagId = await tag(ownerId, first.id, 'Errands');
        await tagsRepo.link(getConn(), second.id, tagId);

        const response = await send('delete', ownerId, `/api/reminders/${first.id}/tags/${tagId}`);

        expect(response.status).toBe(200);
        expect(await tagCount(ownerId)).toBe(1);
        const kept = await send('get', ownerId, `/api/reminders/${second.id}`);
        expect(kept.body.data.tags).toEqual([{ id: tagId, name: 'Errands' }]);
    });

    test('answers 404 when the reminder lacks that tag', async () => {
        const ownerId = await createTestUser(getConn());
        const withTag = await mk(ownerId);
        const without = await mk(ownerId);
        const tagId = await tag(ownerId, withTag.id, 'Errands');

        expect((await send('delete', ownerId, `/api/reminders/${without.id}/tags/${tagId}`)).status).toBe(404);
        expect(await tagCount(ownerId)).toBe(1);
    });

    test("answers 403 for another user's reminder", async () => {
        const ownerId = await createTestUser(getConn());
        const otherId = await createTestUser(getConn());
        const { id } = await mk(ownerId);
        const tagId = await tag(ownerId, id, 'Errands');

        expect((await send('delete', otherId, `/api/reminders/${id}/tags/${tagId}`)).status).toBe(403);
        expect(await tagCount(ownerId)).toBe(1);
    });

    test('answers 400 for a bad tag id', async () => {
        const ownerId = await createTestUser(getConn());
        const { id } = await mk(ownerId);

        expect((await send('delete', ownerId, `/api/reminders/${id}/tags/abc`)).status).toBe(400);
    });
});

describe('tags on lists and repeats', () => {
    test('GET /api/reminders shows each reminders own tags', async () => {
        const ownerId = await createTestUser(getConn());
        const tagged = await mk(ownerId, { title: 'Tagged' });
        const plain = await mk(ownerId, { title: 'Plain' });
        await tag(ownerId, tagged.id, 'Errands');

        const response = await send('get', ownerId, '/api/reminders');

        const byId = Object.fromEntries(response.body.data.reminders.map((r) => [r.id, r.tags]));
        expect(byId[tagged.id]).toEqual([expect.objectContaining({ name: 'Errands' })]);
        expect(byId[plain.id]).toEqual([]);
    });

    test('done on a repeating tagged reminder gives the next reminder the same tags', async () => {
        const ownerId = await createTestUser(getConn());
        const { id } = await mk(ownerId, { dueDate: '2026-10-05', repeatRule: 'daily' });
        const tagId = await tag(ownerId, id, 'Errands');

        const response = await send('post', ownerId, `/api/reminders/${id}/done`);

        expect(response.status).toBe(200);
        expect(response.body.data.next.id).not.toBe(id);
        expect(response.body.data.next.tags).toEqual([{ id: tagId, name: 'Errands' }]);
    });
});
