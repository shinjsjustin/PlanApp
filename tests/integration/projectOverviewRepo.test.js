'use strict';

const { useTransaction, createTestUser } = require('../helpers/db');
const repo = require('../../src/db/repositories/projectOverviewRepo');

const getConn = useTransaction();
const ISO_Z = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

const createProject = async (conn, ownerId) => {
    const [result] = await conn.execute('INSERT INTO projects (owner_id, title) VALUES (?, ?)', [ownerId, 'P']);
    return result.insertId;
};

const twoProjects = async () => {
    const conn = getConn();
    const ownerId = await createTestUser(conn);
    return { conn, a: await createProject(conn, ownerId), b: await createProject(conn, ownerId) };
};

const setStamp = (conn, table, id, column, value) =>
    conn.execute(`UPDATE ${table} SET ${column} = ? WHERE id = ?`, [value, id]);

describe('purpose', () => {
    test('returns empty text and null updatedAt when no row exists', async () => {
        const { conn, a } = await twoProjects();

        expect(await repo.getPurpose(conn, a)).toEqual({ purpose: '', updatedAt: null });
    });

    test('setPurpose upserts per project and records the actor', async () => {
        const { conn, a, b } = await twoProjects();

        await repo.setPurpose(conn, a, 'first', 'justin');
        await repo.setPurpose(conn, a, 'second', 'bourne');

        const got = await repo.getPurpose(conn, a);
        expect(got.purpose).toBe('second');
        expect(got.updatedAt).toMatch(ISO_Z);
        const [rows] = await conn.execute('SELECT updated_by FROM project_overview WHERE project_id = ?', [a]);
        expect(rows).toEqual([{ updated_by: 'bourne' }]);
        expect(await repo.getPurpose(conn, b)).toEqual({ purpose: '', updatedAt: null });
    });
});

describe('blockers', () => {
    test('creates, finds and updates a blocker within its project', async () => {
        const { conn, a, b } = await twoProjects();

        const blocker = await repo.createBlocker(conn, a, { title: 'Wait', detail: null }, 'justin');
        expect(blocker).toMatchObject({ title: 'Wait', detail: null, created_by: 'justin', cleared_at: null });
        expect(blocker.created_at).toMatch(ISO_Z);

        const updated = await repo.updateBlocker(conn, a, blocker.id, { title: 'Wait more', detail: 'why' });
        expect(updated).toMatchObject({ id: blocker.id, title: 'Wait more', detail: 'why' });
        const titleOnly = await repo.updateBlocker(conn, a, blocker.id, { title: 'T2' });
        expect(titleOnly).toMatchObject({ title: 'T2', detail: 'why' });

        expect(await repo.findBlocker(conn, b, blocker.id)).toBeNull();
        expect(await repo.updateBlocker(conn, b, blocker.id, { title: 'x' })).toBeNull();
    });

    test('clearBlocker stamps cleared_at and cleared_by and hides it from the open list', async () => {
        const { conn, a } = await twoProjects();
        const blocker = await repo.createBlocker(conn, a, { title: 'One', detail: null }, 'justin');

        const cleared = await repo.clearBlocker(conn, a, blocker.id, 'bourne');

        expect(cleared.cleared_by).toBe('bourne');
        expect(cleared.cleared_at).toMatch(ISO_Z);
        expect(await repo.listOpenBlockers(conn, a)).toEqual([]);
        expect((await repo.findBlocker(conn, a, blocker.id)).cleared_by).toBe('bourne');
    });

    test('clearBlocker returns null for another project or an already cleared blocker', async () => {
        const { conn, a, b } = await twoProjects();
        const blocker = await repo.createBlocker(conn, a, { title: 'One', detail: null }, 'justin');

        expect(await repo.clearBlocker(conn, b, blocker.id, 'justin')).toBeNull();
        await repo.clearBlocker(conn, a, blocker.id, 'justin');
        expect(await repo.clearBlocker(conn, a, blocker.id, 'bourne')).toBeNull();
        expect((await repo.findBlocker(conn, a, blocker.id)).cleared_by).toBe('justin');
    });

    test('listOpenBlockers is scoped to the project and ordered by created_at then id', async () => {
        const { conn, a, b } = await twoProjects();
        const first = await repo.createBlocker(conn, a, { title: 'first', detail: null }, 'justin');
        const second = await repo.createBlocker(conn, a, { title: 'second', detail: null }, 'justin');
        const third = await repo.createBlocker(conn, a, { title: 'third', detail: null }, 'justin');
        await repo.createBlocker(conn, b, { title: 'other', detail: null }, 'justin');
        await setStamp(conn, 'project_blockers', first.id, 'created_at', '2026-01-02 00:00:00.000');
        await setStamp(conn, 'project_blockers', second.id, 'created_at', '2026-01-01 00:00:00.000');
        await setStamp(conn, 'project_blockers', third.id, 'created_at', '2026-01-01 00:00:00.000');

        const open = await repo.listOpenBlockers(conn, a);

        expect(open.map((row) => row.title)).toEqual(['second', 'third', 'first']);
    });
});

describe('notes', () => {
    test('creates, finds, updates and deletes a note within its project', async () => {
        const { conn, a, b } = await twoProjects();

        const note = await repo.createNote(conn, a, 'hello', 'justin');
        expect(note).toMatchObject({ text: 'hello', updated_by: 'justin' });
        expect(note.created_at).toMatch(ISO_Z);

        expect(await repo.findNote(conn, b, note.id)).toBeNull();
        expect(await repo.updateNote(conn, b, note.id, 'nope', 'bourne')).toBeNull();
        expect(await repo.deleteNote(conn, b, note.id)).toBe(false);

        const updated = await repo.updateNote(conn, a, note.id, 'changed', 'bourne');
        expect(updated).toMatchObject({ id: note.id, text: 'changed', updated_by: 'bourne' });

        expect(await repo.deleteNote(conn, a, note.id)).toBe(true);
        expect(await repo.findNote(conn, a, note.id)).toBeNull();
        expect(await repo.deleteNote(conn, a, note.id)).toBe(false);
    });

    test('listNotes and latestNote order by updated_at desc then id desc and ignore other projects', async () => {
        const { conn, a, b } = await twoProjects();
        const old = await repo.createNote(conn, a, 'old', 'justin');
        const tieLow = await repo.createNote(conn, a, 'tieLow', 'justin');
        const tieHigh = await repo.createNote(conn, a, 'tieHigh', 'justin');
        await repo.createNote(conn, b, 'other', 'justin');
        await setStamp(conn, 'project_notes', old.id, 'updated_at', '2026-01-01 00:00:00.000');
        await setStamp(conn, 'project_notes', tieLow.id, 'updated_at', '2026-02-01 00:00:00.000');
        await setStamp(conn, 'project_notes', tieHigh.id, 'updated_at', '2026-02-01 00:00:00.000');

        expect((await repo.listNotes(conn, a)).map((row) => row.text)).toEqual(['tieHigh', 'tieLow', 'old']);
        expect((await repo.latestNote(conn, a)).text).toBe('tieHigh');
        expect((await repo.listNotes(conn, b)).map((row) => row.text)).toEqual(['other']);
    });

    test('latestNote is null when the project has no notes', async () => {
        const { conn, a } = await twoProjects();

        expect(await repo.latestNote(conn, a)).toBeNull();
    });
});

describe('changes', () => {
    test('addChange stores the entry and returns it with a Z instant', async () => {
        const { conn, a } = await twoProjects();

        const change = await repo.addChange(conn, a, {
            kind: 'posted',
            text: 'did a thing',
            actor: 'bourne',
            source: 'hub',
        });

        expect(change).toMatchObject({ kind: 'posted', text: 'did a thing', actor: 'bourne', source: 'hub' });
        expect(change.created_at).toMatch(ISO_Z);
    });

    test('addChange truncates text to 300 characters', async () => {
        const { conn, a } = await twoProjects();

        const change = await repo.addChange(conn, a, {
            kind: 'posted',
            text: 'x'.repeat(350),
            actor: 'justin',
            source: 'api',
        });

        expect(change.text).toBe('x'.repeat(300));
    });

    test('listChanges is newest first with id tiebreak, limited and project scoped', async () => {
        const { conn, a, b } = await twoProjects();
        const add = (projectId, text) =>
            repo.addChange(conn, projectId, { kind: 'posted', text, actor: 'justin', source: 'api' });
        const oldest = await add(a, 'oldest');
        const tieLow = await add(a, 'tieLow');
        const tieHigh = await add(a, 'tieHigh');
        await add(b, 'other');
        await setStamp(conn, 'project_changes', oldest.id, 'created_at', '2026-01-01 00:00:00.000');
        await setStamp(conn, 'project_changes', tieLow.id, 'created_at', '2026-02-01 00:00:00.000');
        await setStamp(conn, 'project_changes', tieHigh.id, 'created_at', '2026-02-01 00:00:00.000');

        expect((await repo.listChanges(conn, a, 10)).map((row) => row.text)).toEqual(['tieHigh', 'tieLow', 'oldest']);
        expect((await repo.listChanges(conn, a, 2)).map((row) => row.text)).toEqual(['tieHigh', 'tieLow']);
        expect((await repo.listChanges(conn, b, 10)).map((row) => row.text)).toEqual(['other']);
    });
});
