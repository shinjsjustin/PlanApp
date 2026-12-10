'use strict';

const request = require('supertest');

const app = require('../../src/server');
const { useTransaction, createTestUser } = require('../helpers/db');
const { authHeaderFor } = require('../helpers/auth');

const getConn = useTransaction();

const as = (userId, actor) => ({ Authorization: authHeaderFor(userId), ...(actor && { 'X-Actor': actor }) });
const createProject = async (ownerId) => {
    const [result] = await getConn().execute('INSERT INTO projects (owner_id, title) VALUES (?, ?)', [ownerId, 'P']);
    return result.insertId;
};
const setup = async () => {
    const userId = await createTestUser(getConn());
    return { userId, projectId: await createProject(userId) };
};
const url = (projectId, path) => `/api/projects/${projectId}/${path}`;
const send = (method, userId, path, body, actor) => request(app)[method](path).set(as(userId, actor)).send(body);
const overview = (userId, projectId) => request(app).get(url(projectId, 'overview')).set(as(userId));
const changesOf = async (userId, projectId) => (await request(app).get(url(projectId, 'changes')).set(as(userId))).body.data;
const countRows = async (table, projectId) => {
    const [rows] = await getConn().execute(`SELECT COUNT(*) AS n FROM ${table} WHERE project_id = ?`, [projectId]);
    return rows[0].n;
};

describe('GET /api/projects/:id/overview', () => {
    test('answers the empty shape for a fresh project', async () => {
        const { userId, projectId } = await setup();

        const response = await overview(userId, projectId);

        expect(response.status).toBe(200);
        expect(response.body.data).toEqual({
            purpose: '',
            purposeUpdatedAt: null,
            blockers: [],
            frontierSequenceId: null,
            latestNote: null,
            changes: [],
        });
    });

    test('gathers purpose, open blockers, latest note and the newest 20 changes', async () => {
        const { userId, projectId } = await setup();
        await send('put', userId, url(projectId, 'purpose'), { purpose: 'Ship it' });
        const kept = await send('post', userId, url(projectId, 'blockers'), { title: 'Keep', detail: null });
        const gone = await send('post', userId, url(projectId, 'blockers'), { title: 'Gone', detail: 'x' });
        await send('post', userId, url(projectId, `blockers/${gone.body.data.id}/clear`));
        await send('post', userId, url(projectId, 'notes'), { text: 'old' });
        await send('post', userId, url(projectId, 'notes'), { text: 'new' });
        for (let i = 0; i < 22; i += 1) await send('post', userId, url(projectId, 'changes'), { text: `c${i}` });

        const { body } = await overview(userId, projectId);

        expect(body.data.purpose).toBe('Ship it');
        expect(body.data.purposeUpdatedAt).toMatch(/Z$/);
        expect(body.data.blockers.map((b) => b.id)).toEqual([kept.body.data.id]);
        expect(body.data.latestNote.text).toBe('new');
        expect(body.data.changes).toHaveLength(20);
        expect(body.data.changes[0].text).toBe('c21');
    });

    describe('frontierSequenceId', () => {
        const addSequence = async (projectId, title, position, isFrontier = null) => {
            const conn = getConn();
            const [layers] = await conn.execute('SELECT id FROM layers WHERE project_id = ? LIMIT 1', [projectId]);
            const layerId = layers[0]
                ? layers[0].id
                : (await conn.execute('INSERT INTO layers (project_id, position) VALUES (?, 0)', [projectId]))[0].insertId;
            const [result] = await conn.execute(
                'INSERT INTO sequences (project_id, layer_id, title, position, is_frontier) VALUES (?, ?, ?, ?, ?)',
                [projectId, layerId, title, position, isFrontier]
            );
            return result.insertId;
        };

        test('is the id of the built-in Frontier sequence', async () => {
            const { userId, projectId } = await setup();
            await addSequence(projectId, 'Other', 0);
            const frontier = await addSequence(projectId, 'Frontier', 1, 1);

            expect((await overview(userId, projectId)).body.data.frontierSequenceId).toBe(frontier);
        });

        test('is not displaced by a newer dated "Frontier <date>" sequence', async () => {
            const { userId, projectId } = await setup();
            const frontier = await addSequence(projectId, 'Frontier', 0, 1);
            await addSequence(projectId, 'Frontier Dec 30', 1);

            expect((await overview(userId, projectId)).body.data.frontierSequenceId).toBe(frontier);
        });

        test('is null when the project has only dated Frontier sequences', async () => {
            const { userId, projectId } = await setup();
            await addSequence(projectId, 'Frontier Nov 20', 0);

            expect((await overview(userId, projectId)).body.data.frontierSequenceId).toBeNull();
        });
    });
});

describe('PUT purpose', () => {
    test('saves the purpose and answers it with its instant', async () => {
        const { userId, projectId } = await setup();

        const response = await send('put', userId, url(projectId, 'purpose'), { purpose: 'Why' }, 'bourne');

        expect(response.status).toBe(200);
        expect(response.body.data).toMatchObject({ purpose: 'Why' });
        expect(response.body.data.updatedAt).toMatch(/Z$/);
        const [rows] = await getConn().execute('SELECT updated_by FROM project_overview WHERE project_id = ?', [projectId]);
        expect(rows).toEqual([{ updated_by: 'bourne' }]);
    });

    test.each([
        ['a non-string purpose', { purpose: 5 }],
        ['an unknown field', { purpose: 'x', extra: 1 }],
        ['an overlong purpose', { purpose: 'x'.repeat(2001) }],
    ])('rejects %s with 400 and writes nothing', async (_label, body) => {
        const { userId, projectId } = await setup();

        const response = await send('put', userId, url(projectId, 'purpose'), body);

        expect(response.status).toBe(400);
        expect(await countRows('project_overview', projectId)).toBe(0);
    });
});

describe('blockers', () => {
    test('POST creates a blocker with 201 and logs blocker_added with the bare title', async () => {
        const { userId, projectId } = await setup();

        const response = await send('post', userId, url(projectId, 'blockers'), { title: 'Need key', detail: 'd' }, 'bourne');

        expect(response.status).toBe(201);
        expect(response.body.data).toMatchObject({ title: 'Need key', detail: 'd', createdBy: 'bourne' });
        expect(await changesOf(userId, projectId)).toEqual([
            expect.objectContaining({ kind: 'blocker_added', text: 'Need key', actor: 'bourne' }),
        ]);
    });

    test('PATCH edits a blocker and logs nothing', async () => {
        const { userId, projectId } = await setup();
        const { body } = await send('post', userId, url(projectId, 'blockers'), { title: 'A', detail: null });

        const response = await send('patch', userId, url(projectId, `blockers/${body.data.id}`), { title: 'B' });

        expect(response.status).toBe(200);
        expect(response.body.data.title).toBe('B');
        expect(await changesOf(userId, projectId)).toHaveLength(1);
    });

    test('clear logs blocker_cleared once, then 404 for an already cleared blocker', async () => {
        const { userId, projectId } = await setup();
        const { body } = await send('post', userId, url(projectId, 'blockers'), { title: 'A', detail: null });
        const path = url(projectId, `blockers/${body.data.id}/clear`);

        const first = await send('post', userId, path, undefined, 'bourne');
        const second = await send('post', userId, path);

        expect(first.status).toBe(200);
        expect(first.body.data.id).toBe(body.data.id);
        expect(second.status).toBe(404);
        const log = await changesOf(userId, projectId);
        expect(log.filter((c) => c.kind === 'blocker_cleared')).toEqual([
            expect.objectContaining({ text: 'A', actor: 'bourne' }),
        ]);
    });

    test.each([
        ['a missing title', { detail: null }],
        ['a blank title', { title: '  ', detail: null }],
        ['an unknown field', { title: 'A', detail: null, extra: 1 }],
    ])('POST rejects %s with 400 and writes nothing', async (_label, body) => {
        const { userId, projectId } = await setup();

        const response = await send('post', userId, url(projectId, 'blockers'), body);

        expect(response.status).toBe(400);
        expect(await countRows('project_blockers', projectId)).toBe(0);
        expect(await countRows('project_changes', projectId)).toBe(0);
    });

    test('PATCH rejects an empty body and a bad id with 400', async () => {
        const { userId, projectId } = await setup();
        const { body } = await send('post', userId, url(projectId, 'blockers'), { title: 'A', detail: null });

        expect((await send('patch', userId, url(projectId, `blockers/${body.data.id}`), {})).status).toBe(400);
        expect((await send('patch', userId, url(projectId, 'blockers/abc'), { title: 'B' })).status).toBe(400);
    });

    test('a blocker of another project is 404 to patch and clear', async () => {
        const { userId, projectId } = await setup();
        const other = await createProject(userId);
        const { body } = await send('post', userId, url(other, 'blockers'), { title: 'A', detail: null });

        const patched = await send('patch', userId, url(projectId, `blockers/${body.data.id}`), { title: 'B' });
        const cleared = await send('post', userId, url(projectId, `blockers/${body.data.id}/clear`));

        expect(patched.status).toBe(404);
        expect(cleared.status).toBe(404);
        expect(await countRows('project_changes', projectId)).toBe(0);
    });
});

describe('notes', () => {
    test('POST creates with 201 and logs note_saved with the first line', async () => {
        const { userId, projectId } = await setup();

        const response = await send('post', userId, url(projectId, 'notes'), { text: 'Headline\nmore body' });

        expect(response.status).toBe(201);
        expect(response.body.data).toMatchObject({ text: 'Headline\nmore body', updatedBy: 'justin' });
        expect(await changesOf(userId, projectId)).toEqual([
            expect.objectContaining({ kind: 'note_saved', text: 'Headline', actor: 'justin' }),
        ]);
    });

    test('GET lists newest first, PATCH edits and logs, DELETE removes', async () => {
        const { userId, projectId } = await setup();
        const first = await send('post', userId, url(projectId, 'notes'), { text: 'one' });
        await send('post', userId, url(projectId, 'notes'), { text: 'two' });
        // Back-date both so the patch is strictly newest, whatever millisecond it lands in.
        await getConn().execute(
            'UPDATE project_notes SET updated_at = updated_at - INTERVAL 1 MINUTE WHERE project_id = ?',
            [projectId],
        );

        const patched = await send('patch', userId, url(projectId, `notes/${first.body.data.id}`), { text: 'uno\nx' }, 'bourne');
        const listed = await request(app).get(url(projectId, 'notes')).set(as(userId));
        const removed = await send('delete', userId, url(projectId, `notes/${first.body.data.id}`));
        const after = await request(app).get(url(projectId, 'notes')).set(as(userId));

        expect(patched.body.data).toMatchObject({ text: 'uno\nx', updatedBy: 'bourne' });
        expect(listed.body.data.map((n) => n.text)).toEqual(['uno\nx', 'two']);
        expect(removed.status).toBe(200);
        expect(after.body.data.map((n) => n.text)).toEqual(['two']);
        expect((await changesOf(userId, projectId))[0]).toMatchObject({ kind: 'note_saved', text: 'uno' });
    });

    test.each([
        ['blank text', { text: ' ' }],
        ['overlong text', { text: 'x'.repeat(20001) }],
        ['an unknown field', { text: 'a', extra: 1 }],
    ])('POST rejects %s with 400 and writes nothing', async (_label, body) => {
        const { userId, projectId } = await setup();

        const response = await send('post', userId, url(projectId, 'notes'), body);

        expect(response.status).toBe(400);
        expect(await countRows('project_notes', projectId)).toBe(0);
        expect(await countRows('project_changes', projectId)).toBe(0);
    });

    test('a note of another project is 404 to patch and delete, and survives', async () => {
        const { userId, projectId } = await setup();
        const other = await createProject(userId);
        const { body } = await send('post', userId, url(other, 'notes'), { text: 'mine' });
        const before = await countRows('project_changes', projectId);

        const patched = await send('patch', userId, url(projectId, `notes/${body.data.id}`), { text: 'x' });
        const removed = await send('delete', userId, url(projectId, `notes/${body.data.id}`));

        expect(patched.status).toBe(404);
        expect(removed.status).toBe(404);
        expect(await countRows('project_notes', other)).toBe(1);
        expect(await countRows('project_changes', projectId)).toBe(before);
    });
});

describe('changes', () => {
    test('POST records a posted change with its source, default source otherwise', async () => {
        const { userId, projectId } = await setup();

        const withSource = await send('post', userId, url(projectId, 'changes'), { text: 'did a thing', source: 'bourne-nightly' }, 'bourne');
        const without = await send('post', userId, url(projectId, 'changes'), { text: 'another' });

        expect(withSource.status).toBe(201);
        expect(withSource.body.data).toMatchObject({ kind: 'posted', text: 'did a thing', actor: 'bourne', source: 'bourne-nightly' });
        expect(without.body.data).toMatchObject({ actor: 'justin', source: 'api' });
    });

    test('GET honours limit and lists newest first', async () => {
        const { userId, projectId } = await setup();
        for (const text of ['a', 'b', 'c']) await send('post', userId, url(projectId, 'changes'), { text });

        const response = await request(app).get(url(projectId, 'changes')).query({ limit: '2' }).set(as(userId));

        expect(response.body.data.map((c) => c.text)).toEqual(['c', 'b']);
    });

    test.each([['0'], ['101'], ['abc'], ['-1']])('GET rejects limit=%s with 400', async (limit) => {
        const { userId, projectId } = await setup();

        const response = await request(app).get(url(projectId, 'changes')).query({ limit }).set(as(userId));

        expect(response.status).toBe(400);
    });

    test.each([
        ['blank text', { text: '' }],
        ['a bad source', { text: 'a', source: 'Bad Source' }],
        ['an unknown field', { text: 'a', kind: 'note_saved' }],
    ])('POST rejects %s with 400 and writes nothing', async (_label, body) => {
        const { userId, projectId } = await setup();

        const response = await send('post', userId, url(projectId, 'changes'), body);

        expect(response.status).toBe(400);
        expect(await countRows('project_changes', projectId)).toBe(0);
    });
});

describe('X-Actor', () => {
    test('a bad actor is 400 on a write and nothing is written', async () => {
        const { userId, projectId } = await setup();

        const response = await send('post', userId, url(projectId, 'blockers'), { title: 'A', detail: null }, 'mallory');

        expect(response.status).toBe(400);
        expect(await countRows('project_blockers', projectId)).toBe(0);
    });
});

describe('access', () => {
    test('no token is 401', async () => {
        const { projectId } = await setup();

        expect((await request(app).get(url(projectId, 'overview'))).status).toBe(401);
        expect((await request(app).put(url(projectId, 'purpose')).send({ purpose: 'x' })).status).toBe(401);
    });

    test("another user's project is 403 or 404 on every route and nothing is written", async () => {
        const { projectId } = await setup();
        const intruder = await createTestUser(getConn());
        const calls = [
            ['get', 'overview', undefined],
            ['put', 'purpose', { purpose: 'x' }],
            ['post', 'blockers', { title: 'A', detail: null }],
            ['get', 'notes', undefined],
            ['post', 'notes', { text: 'a' }],
            ['get', 'changes', undefined],
            ['post', 'changes', { text: 'a' }],
        ];

        for (const [method, path, body] of calls) {
            const response = await send(method, intruder, url(projectId, path), body);
            expect([403, 404]).toContain(response.status);
        }
        expect(await countRows('project_overview', projectId)).toBe(0);
        expect(await countRows('project_blockers', projectId)).toBe(0);
        expect(await countRows('project_notes', projectId)).toBe(0);
        expect(await countRows('project_changes', projectId)).toBe(0);
    });

    test('a bad project id is 400', async () => {
        const { userId } = await setup();

        expect((await overview(userId, 'abc')).status).toBe(400);
    });
});
