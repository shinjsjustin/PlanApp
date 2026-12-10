'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');

const { useTransaction, createTestUser } = require('../helpers/db');
const layersRepo = require('../../src/db/repositories/layersRepo');
const projectsRepo = require('../../src/db/repositories/projectsRepo');
const projectThoughtsRepo = require('../../src/db/repositories/projectThoughtsRepo');
const sequencesRepo = require('../../src/db/repositories/sequencesRepo');
const todosRepo = require('../../src/db/repositories/todosRepo');
const { runTidy } = require('../../scripts/tidyFrontier');

const getConn = useTransaction();

const backupDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tidy-frontier-'));
const goodBackup = path.join(backupDir, 'backup.sql');
const emptyBackup = path.join(backupDir, 'empty.sql');
fs.writeFileSync(goodBackup, '-- dump');
fs.writeFileSync(emptyBackup, '');

afterAll(() => fs.rmSync(backupDir, { recursive: true, force: true }));

const addNote = (conn, projectId, text, createdAt) =>
    conn.execute(
        `INSERT INTO project_notes (project_id, text, created_at, updated_at, updated_by)
         VALUES (?, ?, ?, ?, 'justin')`,
        [projectId, text, createdAt, createdAt]
    );

const titlesOf = async (conn, projectId) =>
    (await sequencesRepo.listByProject(conn, projectId)).map((sequence) => sequence.title);

const countNotes = async (conn, projectId) => {
    const [rows] = await conn.execute('SELECT COUNT(*) AS n FROM project_notes WHERE project_id = ?', [projectId]);
    return rows[0].n;
};

// One project without a Frontier, holding two dated Frontiers (one with to-dos),
// a keeper; a second project that already has its Frontier; three notes.
const seed = async (conn) => {
    const ownerId = await createTestUser(conn);

    const bare = await projectsRepo.create(conn, { ownerId, title: 'Bare' });
    const layer = await layersRepo.create(conn, { projectId: bare.id, title: 'Layer' });
    const dated = await sequencesRepo.create(conn, { layerId: layer.id, title: 'Frontier Oct 19' });
    await sequencesRepo.create(conn, { layerId: layer.id, title: 'Frontier Oct 20' });
    await sequencesRepo.create(conn, { layerId: layer.id, title: 'Frontier ideas' });
    await sequencesRepo.create(conn, { layerId: layer.id, title: 'Oct 19' });
    await todosRepo.create(conn, { projectId: bare.id, text: 'a', sequenceId: dated.id });
    await todosRepo.create(conn, { projectId: bare.id, text: 'b', sequenceId: dated.id });
    const loose = await todosRepo.create(conn, { projectId: bare.id, text: 'loose' });
    await addNote(conn, bare.id, 'second', '2026-10-02 10:00:00.000');
    await addNote(conn, bare.id, 'first', '2026-10-01 10:00:00.000');
    await projectThoughtsRepo.save(conn, bare.id, 'existing');

    const full = await projectsRepo.create(conn, { ownerId, title: 'Full' });
    const fullLayer = await layersRepo.create(conn, { projectId: full.id, title: 'Layer' });
    await sequencesRepo.createFrontier(conn, full.id, fullLayer.id);
    await addNote(conn, full.id, 'only', '2026-10-03 10:00:00.000');

    return { ownerId, bare, full, loose };
};

describe('runTidy dry run', () => {
    it('changes nothing and counts what apply would do', async () => {
        const conn = getConn();
        const { ownerId, bare, full } = await seed(conn);

        const result = await runTidy({ ownerId, apply: false });

        expect(result).toEqual({
            applied: false,
            frontiersToAdd: 1,
            sequencesToDelete: 2,
            todosToDelete: 2,
            notesToMove: 3,
        });
        expect(await titlesOf(conn, bare.id)).toEqual(['Frontier Oct 19', 'Frontier Oct 20', 'Frontier ideas', 'Oct 19']);
        expect(await titlesOf(conn, full.id)).toEqual(['Frontier']);
        expect(await countNotes(conn, bare.id)).toBe(2);
        expect((await projectThoughtsRepo.findByProject(conn, bare.id)).text).toBe('existing');
    });
});

describe('runTidy apply guard', () => {
    it.each([
        ['no backup path', undefined],
        ['a missing backup file', path.join(backupDir, 'nope.sql')],
        ['an empty backup file', emptyBackup],
    ])('rejects with %s and changes nothing', async (_name, backupPath) => {
        const conn = getConn();
        const { ownerId, bare } = await seed(conn);

        await expect(runTidy({ ownerId, apply: true, backupPath })).rejects.toThrow(/backup/i);

        expect(await titlesOf(conn, bare.id)).toHaveLength(4);
        expect(await countNotes(conn, bare.id)).toBe(2);
    });
});

describe('runTidy apply', () => {
    it('gives each project one Frontier and deletes dated Frontiers with their to-dos', async () => {
        const conn = getConn();
        const { ownerId, bare, full, loose } = await seed(conn);

        const result = await runTidy({ ownerId, apply: true, backupPath: goodBackup });

        expect(result).toEqual({
            applied: true,
            frontiersToAdd: 1,
            sequencesToDelete: 2,
            todosToDelete: 2,
            notesToMove: 3,
        });
        expect((await titlesOf(conn, bare.id)).sort()).toEqual(['Frontier', 'Frontier ideas', 'Oct 19']);
        expect(await titlesOf(conn, full.id)).toEqual(['Frontier']);
        const remaining = await todosRepo.listByProject(conn, bare.id);
        expect(remaining.map((todo) => todo.id)).toEqual([loose.id]);
    });

    it('appends every note to project thoughts oldest first and removes the notes', async () => {
        const conn = getConn();
        const { ownerId, bare, full } = await seed(conn);

        await runTidy({ ownerId, apply: true, backupPath: goodBackup });

        expect((await projectThoughtsRepo.findByProject(conn, bare.id)).text).toBe('existing\n\nfirst\n\nsecond');
        expect((await projectThoughtsRepo.findByProject(conn, full.id)).text).toBe('only');
        expect(await countNotes(conn, bare.id)).toBe(0);
        expect(await countNotes(conn, full.id)).toBe(0);
    });

    it('changes nothing on a second apply', async () => {
        const conn = getConn();
        const { ownerId, bare } = await seed(conn);
        await runTidy({ ownerId, apply: true, backupPath: goodBackup });
        const thoughts = await projectThoughtsRepo.findByProject(conn, bare.id);

        const second = await runTidy({ ownerId, apply: true, backupPath: goodBackup });

        expect(second).toEqual({
            applied: true,
            frontiersToAdd: 0,
            sequencesToDelete: 0,
            todosToDelete: 0,
            notesToMove: 0,
        });
        expect(await projectThoughtsRepo.findByProject(conn, bare.id)).toEqual(thoughts);
        expect(await titlesOf(conn, bare.id)).toHaveLength(3);
    });
});
