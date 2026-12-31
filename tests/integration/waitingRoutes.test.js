'use strict';

const request = require('supertest');

const app = require('../../src/server');
const gatesRepo = require('../../src/db/repositories/gatesRepo');
const placesRepo = require('../../src/db/repositories/placesRepo');
const waitingRepo = require('../../src/db/repositories/waitingRepo');
const { useTransaction, createTestUser } = require('../helpers/db');
const { authHeaderFor } = require('../helpers/auth');

const getConn = useTransaction();

const AUTO_SEND_MS = 30 * 60 * 1000;
const as = (userId) => ({ Authorization: authHeaderFor(userId) });
const card = (overrides = {}) => ({ title: 'Pick a venue', body: null, area: 'Events', link: null, weight: 'week', ...overrides });

const call = (method, userId, path, { body, actor, query } = {}) => {
    let req = request(app)[method](`/api/waiting${path}`).set(as(userId));
    if (actor) req = req.set('X-Actor', actor);
    if (query) req = req.query(query);
    return body === undefined ? req : req.send(body);
};
const putCard = (userId, id, body = card(), actor) => call('put', userId, `/cards/${id}`, { body, actor });
const getAll = (userId) => call('get', userId, '/');
const markDone = (userId, id) => call('post', userId, `/cards/${id}/done`, { body: {} });
const age = (lineId, ms) =>
    getConn().execute('UPDATE waiting_tray_lines SET created_at = ? WHERE id = ?', [
        new Date(Date.now() - ms).toISOString().slice(0, 23).replace('T', ' '),
        lineId,
    ]);

describe('GET /api/waiting', () => {
    test('gives the fallback zone, no gates, no cards and an empty tray', async () => {
        const userId = await createTestUser(getConn());

        const response = await getAll(userId);

        expect(response.status).toBe(200);
        expect(response.body.data).toEqual({
            timeZone: 'America/Los_Angeles',
            gates: [],
            cards: [],
            tray: { lines: [], autoSendAt: null, lastBatch: null },
        });
    });

    test('sorts open cards by weight, lists open gates and the saved zone', async () => {
        const userId = await createTestUser(getConn());
        await putCard(userId, 'w', card({ title: 'Whenever', weight: 'whenever' }));
        await putCard(userId, 'u', card({ title: 'Urgent', weight: 'urgent' }));
        await gatesRepo.openGate(
            getConn(),
            userId,
            'g1',
            { title: 'Plan', area: null, kind: 'plan', ahead: 'a', ifNothing: 'b', minWindowHours: 0, closesAt: new Date(Date.now() + 86400000).toISOString() },
            { actor: 'bourne', now: new Date(), timeZone: 'UTC' }
        );
        await call('put', userId, '/settings', { body: { timeZone: 'Asia/Seoul' } });

        const { data } = (await getAll(userId)).body;

        expect(data.timeZone).toBe('Asia/Seoul');
        expect(data.cards.map((c) => c.id)).toEqual(['u', 'w']);
        expect(data.gates).toEqual([expect.objectContaining({ id: 'g1', title: 'Plan' })]);
    });

    test('a bad X-Actor gives 400 and the sweep writes nothing', async () => {
        const userId = await createTestUser(getConn());
        await putCard(userId, 'c1');
        const lineId = (await markDone(userId, 'c1')).body.data.trayLine.id;
        await age(lineId, AUTO_SEND_MS + 60000);

        const response = await call('get', userId, '/', { actor: 'mallory' });
        const [batches] = await getConn().execute('SELECT id FROM waiting_batches WHERE owner_id = ?', [userId]);

        expect(response.status).toBe(400);
        expect(batches).toEqual([]);
    });

    test('does not show another owner cards', async () => {
        const userId = await createTestUser(getConn());
        const otherId = await createTestUser(getConn());
        await putCard(otherId, 'c1');

        expect((await getAll(userId)).body.data.cards).toEqual([]);
    });
});

describe('PUT /api/waiting/settings', () => {
    test('rejects an unknown zone with 400 and keeps the fallback', async () => {
        const userId = await createTestUser(getConn());

        const response = await call('put', userId, '/settings', { body: { timeZone: 'Mars/Base' } });

        expect(response.status).toBe(400);
        expect((await getAll(userId)).body.data.timeZone).toBe('America/Los_Angeles');
    });
});

describe('PUT and DELETE /api/waiting/cards/:id', () => {
    test('201 on create then 200 on update, stored as bourne', async () => {
        const userId = await createTestUser(getConn());

        const created = await putCard(userId, 'c1', card(), 'bourne');
        const updated = await putCard(userId, 'c1', card({ title: 'Renamed' }), 'justin');

        expect(created.status).toBe(201);
        expect(created.body.data.card).toMatchObject({ id: 'c1', title: 'Pick a venue', status: 'open', updatedBy: 'bourne' });
        expect(updated.status).toBe(200);
        expect(updated.body.data.card).toMatchObject({ title: 'Renamed', updatedBy: 'justin' });
    });

    test('defaults the actor to justin', async () => {
        const userId = await createTestUser(getConn());

        const response = await putCard(userId, 'c1');

        expect(response.body.data.card.updatedBy).toBe('justin');
    });

    test.each([
        ['a bad actor', 'c1', card(), 'mallory'],
        ['a bad id', 'bad%20id!', card(), undefined],
        ['an unknown field', 'c1', card({ extra: 1 }), undefined],
        ['a bad weight', 'c1', card({ weight: 'soon' }), undefined],
    ])('rejects %s with 400 and writes nothing', async (_label, id, body, actor) => {
        const userId = await createTestUser(getConn());

        const response = await call('put', userId, `/cards/${id}`, { body, actor });

        expect(response.status).toBe(400);
        expect((await getAll(userId)).body.data.cards).toEqual([]);
    });

    const rowOf = async (userId, id) => {
        const [[row]] = await getConn().execute('SELECT * FROM waiting_cards WHERE owner_id = ? AND external_id = ?', [userId, id]);
        return row;
    };

    const answered = {
        tray: async (userId) => {
            await putCard(userId, 'venue');
            await call('post', userId, '/cards/venue/reply', { body: { text: 'ok' } });
            return 'venue';
        },
        sent: async (userId) => {
            await answered.tray(userId);
            await call('post', userId, '/tray/send', { body: {} });
            return 'venue';
        },
        done: async (userId) => {
            const created = await call('post', userId, '/cards', { body: { title: 'Call mom' } });
            const { id } = created.body.data.card;
            await markDone(userId, id);
            return id;
        },
    };

    test.each(Object.keys(answered))('refuses a new question on a %s card with 409 and changes nothing', async (status) => {
        const userId = await createTestUser(getConn());
        const id = await answered[status](userId);
        const before = await rowOf(userId, id);

        const response = await putCard(userId, id, card({ title: 'A new question' }), 'bourne');

        expect(before.status).toBe(status);
        expect(response.status).toBe(409);
        expect(response.body.error).toBe('Card was already answered; use a new id');
        expect(await rowOf(userId, id)).toEqual(before);
    });

    test('refuses a card answered between the first read and the lock', async () => {
        const userId = await createTestUser(getConn());
        await answered.tray(userId);
        const before = await rowOf(userId, 'venue');
        // The transaction's snapshot can still say open after Justin has answered; only the locked read is current.
        const { findCard } = waitingRepo;
        const spy = jest
            .spyOn(waitingRepo, 'findCard')
            .mockImplementationOnce(async (...args) => ({ ...(await findCard(...args)), status: 'open' }));

        const response = await putCard(userId, 'venue', card({ title: 'A new question' }), 'bourne');
        spy.mockRestore();

        expect(response.status).toBe(409);
        expect(await rowOf(userId, 'venue')).toEqual(before);
    });

    test('updates a snoozed card with 200', async () => {
        const userId = await createTestUser(getConn());
        await putCard(userId, 'venue');
        await call('post', userId, '/cards/venue/later', { body: { until: '2099-01-01T00:00:00.000Z' } });

        const response = await putCard(userId, 'venue', card({ title: 'Renamed' }), 'bourne');

        expect(response.status).toBe(200);
        expect(response.body.data.card).toMatchObject({ title: 'Renamed', status: 'open' });
    });

    test('deletes a card, 404 the second time and for another owner', async () => {
        const userId = await createTestUser(getConn());
        const otherId = await createTestUser(getConn());
        await putCard(userId, 'c1');

        expect((await call('delete', otherId, '/cards/c1')).status).toBe(404);
        expect((await call('delete', userId, '/cards/c1')).status).toBe(200);
        expect((await call('delete', userId, '/cards/c1')).status).toBe(404);
        expect((await getAll(userId)).body.data.cards).toEqual([]);
    });

    test('401 without a token', async () => {
        const response = await request(app).put('/api/waiting/cards/c1').send(card());

        expect(response.status).toBe(401);
    });
});

describe('card actions and the tray', () => {
    test('done puts the card in the tray with its line and autoSendAt', async () => {
        const userId = await createTestUser(getConn());
        await putCard(userId, 'c1');

        const response = await markDone(userId, 'c1');
        const { data } = (await getAll(userId)).body;

        expect(response.status).toBe(200);
        expect(response.body.data.trayLine).toMatchObject({ cardId: 'c1', kind: 'done', line: 'Done: c1 "Pick a venue"' });
        expect(data.cards).toEqual([]);
        expect(data.tray.lines).toHaveLength(1);
        expect(Date.parse(data.tray.autoSendAt)).toBe(Date.parse(data.tray.lines[0].createdAt) + AUTO_SEND_MS);
    });

    test('reply adds a line with the text; 409 when the card is not open', async () => {
        const userId = await createTestUser(getConn());
        await putCard(userId, 'c1');

        const reply = await call('post', userId, '/cards/c1/reply', { body: { text: 'Yes please' } });
        const again = await call('post', userId, '/cards/c1/reply', { body: { text: 'Twice' } });

        expect(reply.body.data.trayLine).toMatchObject({ kind: 'reply', replyText: 'Yes please', line: 'Reply on c1 "Pick a venue": Yes please' });
        expect(again.status).toBe(409);
        expect((await getAll(userId)).body.data.tray.lines).toHaveLength(1);
    });

    test('404 for an unknown card and another owner card; 400 for an empty reply', async () => {
        const userId = await createTestUser(getConn());
        const otherId = await createTestUser(getConn());
        await putCard(otherId, 'c1');
        await putCard(userId, 'c2');

        expect((await markDone(userId, 'c1')).status).toBe(404);
        expect((await markDone(userId, 'nope')).status).toBe(404);
        expect((await call('post', userId, '/cards/c2/reply', { body: { text: '  ' } })).status).toBe(400);
        expect((await getAll(userId)).body.data.tray.lines).toEqual([]);
    });

    test('later hides the card until the time and sends nothing', async () => {
        const userId = await createTestUser(getConn());
        await putCard(userId, 'c1');
        const until = new Date(Date.now() + 3600000).toISOString();

        const response = await call('post', userId, '/cards/c1/later', { body: { until } });
        const { data } = (await getAll(userId)).body;

        expect(response.status).toBe(200);
        expect(response.body.data.card).toMatchObject({ id: 'c1', snoozedUntil: until });
        expect(data.cards).toEqual([]);
        expect(data.tray.lines).toEqual([]);
        expect((await call('post', userId, '/cards/c1/later', { body: { until: 'tomorrow' } })).status).toBe(400);
    });

    test('undo removes an unsent line and reopens the card; 409 once sent; 404 for another owner', async () => {
        const userId = await createTestUser(getConn());
        const otherId = await createTestUser(getConn());
        await putCard(userId, 'c1');
        await putCard(userId, 'c2');
        const first = (await markDone(userId, 'c1')).body.data.trayLine.id;
        const second = (await markDone(userId, 'c2')).body.data.trayLine.id;

        expect((await call('delete', otherId, `/tray/${first}`)).status).toBe(404);
        expect((await call('delete', userId, `/tray/${first}`)).status).toBe(200);
        expect((await getAll(userId)).body.data.cards.map((c) => c.id)).toEqual(['c1']);
        await call('post', userId, '/tray/send', { body: {} });
        expect((await call('delete', userId, `/tray/${second}`)).status).toBe(409);
        expect((await call('delete', userId, '/tray/abc')).status).toBe(400);
    });

    test('send makes a batch (201) shown as lastBatch; 409 when the tray is empty', async () => {
        const userId = await createTestUser(getConn());
        await putCard(userId, 'c1');
        await markDone(userId, 'c1');

        const sent = await call('post', userId, '/tray/send', { body: {}, actor: 'bourne' });
        const empty = await call('post', userId, '/tray/send', { body: {} });
        const { data } = (await getAll(userId)).body;

        expect(sent.status).toBe(201);
        expect(sent.body.data.batch).toMatchObject({ text: 'Done: c1 "Pick a venue"', sentBy: 'justin', receivedAt: null });
        expect(sent.body.data.batch.lines).toHaveLength(1);
        expect(empty.status).toBe(409);
        expect(data.tray).toMatchObject({ lines: [], autoSendAt: null, lastBatch: { id: sent.body.data.batch.id } });
    });

    test('lastBatch stays the newest batch after Bourne marks it received', async () => {
        const userId = await createTestUser(getConn());
        await putCard(userId, 'c1');
        await markDone(userId, 'c1');
        const first = (await call('post', userId, '/tray/send', { body: {} })).body.data.batch;
        await putCard(userId, 'c2');
        await markDone(userId, 'c2');
        const second = (await call('post', userId, '/tray/send', { body: {} })).body.data.batch;
        await call('post', userId, `/batches/${second.id}/received`, { body: {}, actor: 'bourne' });

        const { data } = (await getAll(userId)).body;

        expect(first.id).not.toBe(second.id);
        expect(data.tray.lastBatch).toMatchObject({ id: second.id, receivedAt: expect.any(String) });
        expect(data.tray.lastBatch.lines).toHaveLength(1);
    });

    test('a request auto-sends the caller tray that has sat for 30 minutes', async () => {
        const userId = await createTestUser(getConn());
        await putCard(userId, 'c1');
        const lineId = (await markDone(userId, 'c1')).body.data.trayLine.id;
        await age(lineId, AUTO_SEND_MS + 60000);

        const { data } = (await getAll(userId)).body;

        expect(data.tray.lines).toEqual([]);
        expect(data.tray.lastBatch).toMatchObject({ sentBy: 'auto' });
    });
});

describe('GET /api/waiting/feed and POST /batches/:id/received', () => {
    test('gives events since the cursor and every unreceived batch until receipt', async () => {
        const userId = await createTestUser(getConn());
        await putCard(userId, 'c1');
        await markDone(userId, 'c1');
        const batch = (await call('post', userId, '/tray/send', { body: {} })).body.data.batch;

        const feed = await call('get', userId, '/feed', { query: { since: '0' } });
        const received = await call('post', userId, `/batches/${batch.id}/received`, { body: {} });
        const after = await call('get', userId, '/feed', { query: { since: feed.body.data.cursor } });

        expect(feed.status).toBe(200);
        expect(feed.body.data).toMatchObject({ cursor: 0, events: [], batches: [expect.objectContaining({ id: batch.id })] });
        expect(received.body.data.batch.receivedAt).toEqual(expect.any(String));
        expect(after.body.data.batches).toEqual([]);
    });

    test('feed lists gate events; a bad since gives 400', async () => {
        const userId = await createTestUser(getConn());
        await gatesRepo.openGate(
            getConn(),
            userId,
            'g1',
            { title: 'Plan', area: null, kind: 'plan', ahead: 'a', ifNothing: 'b', minWindowHours: 0, closesAt: new Date(Date.now() + 86400000).toISOString() },
            { actor: 'bourne', now: new Date(), timeZone: 'UTC' }
        );

        const feed = await call('get', userId, '/feed', { query: { since: '0' } });

        expect(feed.body.data.events).toEqual([expect.objectContaining({ gateId: 'g1', kind: 'opened', actor: 'bourne' })]);
        expect(feed.body.data.cursor).toBe(feed.body.data.events[0].id);
        expect((await call('get', userId, '/feed', { query: { since: '-1' } })).status).toBe(400);
    });

    test('receipt is 404 for another owner batch and 400 for a bad id', async () => {
        const userId = await createTestUser(getConn());
        const otherId = await createTestUser(getConn());
        await putCard(otherId, 'c1');
        await markDone(otherId, 'c1');
        const batch = (await call('post', otherId, '/tray/send', { body: {} })).body.data.batch;

        expect((await call('post', userId, `/batches/${batch.id}/received`, { body: {} })).status).toBe(404);
        expect((await call('post', userId, '/batches/x/received', { body: {} })).status).toBe(400);
        expect((await call('get', otherId, '/feed')).body.data.batches[0].receivedAt).toBeNull();
    });
});

describe('Justin cards', () => {
    const create = (userId, body = { title: 'Call mom' }) => call('post', userId, '/cards', { body });

    test('create answers 201 with owner justin, the saved zone and tags linked by name', async () => {
        const userId = await createTestUser(getConn());
        await call('put', userId, '/settings', { body: { timeZone: 'Asia/Seoul' } });

        const response = await create(userId, { title: 'Call mom', tags: ['Family', 'family', 'Phone'] });

        expect(response.status).toBe(201);
        expect(response.body.data.card).toMatchObject({
            owner: 'justin',
            title: 'Call mom',
            status: 'open',
            timeZone: 'Asia/Seoul',
            tags: [{ id: expect.any(Number), name: 'Family' }, { id: expect.any(Number), name: 'Phone' }],
        });
    });

    test('create without a saved zone uses the default zone; an unknown field is 400', async () => {
        const userId = await createTestUser(getConn());

        expect((await create(userId)).body.data.card.timeZone).toBe('America/Los_Angeles');
        expect((await create(userId, { title: 'x', weight: 'urgent' })).status).toBe(400);
    });

    test('create with another owner place is 403', async () => {
        const userId = await createTestUser(getConn());
        const strangerId = await createTestUser(getConn());
        const place = await placesRepo.create(getConn(), { ownerId: strangerId, name: 'Theirs' });

        expect((await create(userId, { title: 'x', placeId: place.id })).status).toBe(403);
    });

    test('GET lists owner and tags on every card', async () => {
        const userId = await createTestUser(getConn());
        await putCard(userId, 'venue');
        await create(userId, { title: 'Call mom', tags: ['Family'] });

        const cards = (await getAll(userId)).body.data.cards;

        expect(cards).toEqual([
            expect.objectContaining({ id: 'venue', owner: 'bourne', tags: [] }),
            expect.objectContaining({ title: 'Call mom', owner: 'justin', tags: [expect.objectContaining({ name: 'Family' })] }),
        ]);
    });

    test('patch changes fields, replaces tags and drops orphaned tags', async () => {
        const userId = await createTestUser(getConn());
        const id = (await create(userId, { title: 'Call mom', tags: ['Old'] })).body.data.card.id;

        const response = await call('patch', userId, `/cards/${id}`, {
            body: { title: 'Call dad', dueDate: '2026-12-10', dueTime: '09:30', tags: ['New'] },
        });

        expect(response.status).toBe(200);
        expect(response.body.data.card).toMatchObject({
            title: 'Call dad',
            dueDate: '2026-12-10',
            dueTime: '09:30',
            tags: [expect.objectContaining({ name: 'New' })],
        });
        const [rows] = await getConn().execute('SELECT name FROM reminder_tags WHERE owner_id = ?', [userId]);
        expect(rows).toEqual([{ name: 'New' }]);
    });

    test('patch clearing dueDate also clears the stored dueTime', async () => {
        const userId = await createTestUser(getConn());
        const id = (await create(userId, { title: 'Call mom', dueDate: '2026-12-10', dueTime: '09:30' })).body.data.card.id;

        const response = await call('patch', userId, `/cards/${id}`, { body: { dueDate: null } });

        expect(response.status).toBe(200);
        expect(response.body.data.card).toMatchObject({ dueDate: null, dueTime: null });
        const [[row]] = await getConn().execute('SELECT due_date, due_time FROM waiting_cards WHERE external_id = ?', [id]);
        expect(row).toEqual({ due_date: null, due_time: null });
    });

    test('patch setting only dueTime keeps the stored dueDate', async () => {
        const userId = await createTestUser(getConn());
        const id = (await create(userId, { title: 'Call mom', dueDate: '2026-12-10' })).body.data.card.id;

        const response = await call('patch', userId, `/cards/${id}`, { body: { dueTime: '09:30' } });

        expect(response.status).toBe(200);
        expect(response.body.data.card).toMatchObject({ dueDate: '2026-12-10', dueTime: '09:30' });
    });

    test('patch setting dueTime on a card with no date is 400', async () => {
        const userId = await createTestUser(getConn());
        const id = (await create(userId, { title: 'Call mom' })).body.data.card.id;

        const response = await call('patch', userId, `/cards/${id}`, { body: { dueTime: '09:30' } });

        expect(response.status).toBe(400);
    });

    test('patch is 404 for a missing card and 409 for a bourne card', async () => {
        const userId = await createTestUser(getConn());
        await putCard(userId, 'venue');

        expect((await call('patch', userId, '/cards/j-0', { body: { title: 'x' } })).status).toBe(404);
        expect((await call('patch', userId, '/cards/venue', { body: { title: 'x' } })).status).toBe(409);
    });

    test('done closes a justin card quietly: 200, no tray line, feed and tray stay empty', async () => {
        const userId = await createTestUser(getConn());
        const id = (await create(userId)).body.data.card.id;

        const response = await markDone(userId, id);

        expect(response.status).toBe(200);
        expect(response.body.data.card).toMatchObject({ id, status: 'done' });
        expect(response.body.data.trayLine).toBeUndefined();
        const all = (await getAll(userId)).body.data;
        expect(all.cards).toEqual([]);
        expect(all.tray.lines).toEqual([]);
        expect((await call('get', userId, '/feed')).body.data).toMatchObject({ events: [], batches: [] });
        expect((await markDone(userId, id)).status).toBe(409);
    });

    test('reply on a justin card adds a tray line and closes the card', async () => {
        const userId = await createTestUser(getConn());
        const id = (await create(userId)).body.data.card.id;

        const response = await call('post', userId, `/cards/${id}/reply`, { body: { text: 'hi' } });

        expect(response.status).toBe(200);
        expect(response.body.data.trayLine).toMatchObject({ kind: 'reply', replyText: 'hi' });
        const all = (await getAll(userId)).body.data;
        expect(all.cards).toEqual([]);
        expect(all.tray.lines).toHaveLength(1);
        expect((await call('post', userId, `/cards/${id}/reply`, { body: { text: 'hi' } })).status).toBe(409);
    });

    test('bourne PUT, reply and DELETE still work', async () => {
        const userId = await createTestUser(getConn());

        expect((await putCard(userId, 'venue')).status).toBe(201);
        expect((await putCard(userId, 'venue')).status).toBe(200);
        expect((await call('post', userId, '/cards/venue/reply', { body: { text: 'ok' } })).body.data.trayLine.kind).toBe('reply');
        expect((await call('delete', userId, '/cards/venue')).status).toBe(200);
    });

    test('tag add links by name, repeats are 200, and delete unlinks and drops the orphan', async () => {
        const userId = await createTestUser(getConn());
        const id = (await create(userId)).body.data.card.id;

        const added = await call('post', userId, `/cards/${id}/tags`, { body: { name: 'Errands' } });
        const again = await call('post', userId, `/cards/${id}/tags`, { body: { name: 'errands' } });

        expect(added.status).toBe(201);
        expect(again.status).toBe(200);
        expect(added.body.data.card.tags).toEqual([expect.objectContaining({ name: 'Errands' })]);
        const tagId = added.body.data.card.tags[0].id;

        const removed = await call('delete', userId, `/cards/${id}/tags/${tagId}`);

        expect(removed.status).toBe(200);
        expect(removed.body.data.card.tags).toEqual([]);
        expect((await call('delete', userId, `/cards/${id}/tags/${tagId}`)).status).toBe(404);
        const [rows] = await getConn().execute('SELECT id FROM reminder_tags WHERE owner_id = ?', [userId]);
        expect(rows).toEqual([]);
    });

    test('tag routes work on a bourne card and are 404 on another owner card', async () => {
        const userId = await createTestUser(getConn());
        const otherId = await createTestUser(getConn());
        await putCard(userId, 'venue');
        const theirs = (await create(otherId)).body.data.card.id;
        await putCard(otherId, 'theirs-bourne');

        const added = await call('post', userId, '/cards/venue/tags', { body: { name: 'a' } });
        expect(added.status).toBe(201);
        const tagId = added.body.data.card.tags[0].id;
        expect((await call('delete', userId, `/cards/venue/tags/${tagId}`)).status).toBe(200);
        expect((await call('post', userId, `/cards/${theirs}/tags`, { body: { name: 'a' } })).status).toBe(404);
        expect((await call('post', userId, '/cards/theirs-bourne/tags', { body: { name: 'a' } })).status).toBe(404);
        expect((await call('delete', userId, `/cards/${theirs}/tags/${tagId}`)).status).toBe(404);
    });
});
