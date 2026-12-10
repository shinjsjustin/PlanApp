'use strict';

const fs = require('fs');

const pool = require('../src/db/db');
const { withConnection, withTransaction } = require('../src/db/unitOfWork');
const { dateKeyOfTitle } = require('../src/lib/sequenceDate');
const layersRepo = require('../src/db/repositories/layersRepo');
const projectsRepo = require('../src/db/repositories/projectsRepo');
const projectThoughtsRepo = require('../src/db/repositories/projectThoughtsRepo');
const sequencesRepo = require('../src/db/repositories/sequencesRepo');
const todosRepo = require('../src/db/repositories/todosRepo');

const FRONTIER_PREFIX = 'Frontier ';
const NOTE_SEPARATOR = '\n\n';

const isDatedFrontier = (sequence, today) =>
    !sequence.is_frontier &&
    sequence.title.startsWith(FRONTIER_PREFIX) &&
    dateKeyOfTitle(sequence.title, today) !== null;

// No repository lists a project's notes, and they are deleted for good here.
const listNotes = async (conn, projectId) => {
    const [rows] = await conn.execute(
        'SELECT id, text FROM project_notes WHERE project_id = ? ORDER BY created_at, id',
        [projectId]
    );
    return rows;
};

const moveNotes = async (conn, projectId, notes) => {
    const thoughts = await projectThoughtsRepo.findForUpdate(conn, projectId);
    const parts = [thoughts?.text, ...notes.map((note) => note.text)].filter(Boolean);
    await projectThoughtsRepo.save(conn, projectId, parts.join(NOTE_SEPARATOR));
    await conn.query('DELETE FROM project_notes WHERE id IN (?)', [notes.map((note) => note.id)]);
};

const tidyProject = async (conn, project, apply, today) => {
    const counts = { frontiersToAdd: 0, sequencesToDelete: 0, todosToDelete: 0, notesToMove: 0 };

    const dated = (await sequencesRepo.listByProject(conn, project.id)).filter((sequence) =>
        isDatedFrontier(sequence, today)
    );
    for (const sequence of dated) {
        const todos = await todosRepo.listBySequence(conn, sequence.id);
        counts.sequencesToDelete += 1;
        counts.todosToDelete += todos.length;
        if (!apply) continue;
        for (const todo of todos) await todosRepo.remove(conn, todo.id);
        await sequencesRepo.remove(conn, sequence.id);
    }

    const [firstLayer] = await layersRepo.listByProject(conn, project.id);
    if (firstLayer && !(await sequencesRepo.findFrontier(conn, project.id))) {
        counts.frontiersToAdd += 1;
        if (apply) await sequencesRepo.createFrontier(conn, project.id, firstLayer.id);
    }

    const notes = await listNotes(conn, project.id);
    counts.notesToMove += notes.length;
    if (apply && notes.length > 0) await moveNotes(conn, project.id, notes);

    return counts;
};

const sumCounts = (all) =>
    all.reduce(
        (total, counts) => Object.fromEntries(Object.keys(total).map((key) => [key, total[key] + counts[key]])),
        { frontiersToAdd: 0, sequencesToDelete: 0, todosToDelete: 0, notesToMove: 0 }
    );

const tidyOwner = async (conn, ownerId, apply) => {
    const today = new Date().toISOString().slice(0, 10);
    const results = [];
    for (const project of await projectsRepo.listByOwner(conn, ownerId)) {
        results.push(await tidyProject(conn, project, apply, today));
    }
    return { applied: apply, ...sumCounts(results) };
};

const assertBackup = (backupPath) => {
    const isUsable = Boolean(backupPath) && fs.existsSync(backupPath) && fs.statSync(backupPath).size > 0;
    if (!isUsable) throw new Error('Apply needs --backup=<file> naming an existing, non-empty backup file');
};

/**
 * One-time cleanup for one owner: every project gets its Frontier, dated
 * "Frontier <date>" sequences and their to-dos go, and project notes move into
 * the project's thoughts. A dry run only counts; apply needs a backup file.
 */
const runTidy = async ({ ownerId, apply, backupPath }) => {
    if (!apply) return withConnection((conn) => tidyOwner(conn, ownerId, false));

    assertBackup(backupPath);
    return withTransaction((conn) => tidyOwner(conn, ownerId, true));
};

const readFlags = (args) => {
    const index = args.indexOf('--owner');
    const backup = args.find((arg) => arg.startsWith('--backup='));
    return {
        ownerId: Number(args[index + 1]),
        apply: args.includes('--apply'),
        backupPath: backup ? backup.slice('--backup='.length) : undefined,
    };
};

if (require.main === module) {
    const flags = readFlags(process.argv.slice(2));
    const run = Number.isInteger(flags.ownerId) && flags.ownerId > 0
        ? runTidy(flags)
        : Promise.reject(new Error('Usage: node scripts/tidyFrontier.js --owner <id> [--apply --backup=<file>]'));
    run
        .then((result) => console.log(JSON.stringify(result, null, 2)))
        .catch((err) => {
            console.error(err.message);
            process.exitCode = 1;
        })
        .finally(() => pool.end());
}

module.exports = { runTidy };
