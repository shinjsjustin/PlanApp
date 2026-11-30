'use strict';

const { buildAssignments } = require('./sql');

/**
 * Data access for a project's overview: purpose, blockers, notes and the change
 * log. Callers check project ownership first; every child lookup is still scoped
 * to the project id and answers null or false for a row in another project.
 * Instants are DATETIME(3) UTC, set with UTC_TIMESTAMP(3) and read back as ISO
 * strings ending in Z, never Date objects.
 */

const MAX_CHANGE_TEXT = 300;

// DATE_FORMAT's %f is microseconds, so the milliseconds are spliced in by hand.
const isoInstant = (expr) =>
    `CONCAT(DATE_FORMAT(${expr}, '%Y-%m-%dT%H:%i:%s.'), LPAD(MICROSECOND(${expr}) DIV 1000, 3, '0'), 'Z')`;

const BLOCKER_SELECT = `SELECT id, project_id, title, detail, ${isoInstant('created_at')} AS created_at, created_by,
    ${isoInstant('updated_at')} AS updated_at, ${isoInstant('cleared_at')} AS cleared_at, cleared_by
    FROM project_blockers`;

const NOTE_SELECT = `SELECT id, project_id, text, ${isoInstant('created_at')} AS created_at,
    ${isoInstant('updated_at')} AS updated_at, updated_by FROM project_notes`;

const CHANGE_SELECT = `SELECT id, project_id, kind, text, actor, source, ${isoInstant('created_at')} AS created_at
    FROM project_changes`;

const NOTE_ORDER = 'ORDER BY updated_at DESC, id DESC';

const getPurpose = async (conn, projectId) => {
    const [rows] = await conn.execute(
        `SELECT purpose, ${isoInstant('updated_at')} AS updated_at FROM project_overview WHERE project_id = ?`,
        [projectId]
    );

    return rows[0] ? { purpose: rows[0].purpose, updatedAt: rows[0].updated_at } : { purpose: '', updatedAt: null };
};

const setPurpose = async (conn, projectId, purpose, actor) => {
    await conn.execute(
        `INSERT INTO project_overview (project_id, purpose, updated_at, updated_by) VALUES (?, ?, UTC_TIMESTAMP(3), ?)
         ON DUPLICATE KEY UPDATE purpose = VALUES(purpose), updated_at = UTC_TIMESTAMP(3), updated_by = VALUES(updated_by)`,
        [projectId, purpose, actor]
    );

    return getPurpose(conn, projectId);
};

const findBlocker = async (conn, projectId, blockerId) => {
    const [rows] = await conn.execute(`${BLOCKER_SELECT} WHERE project_id = ? AND id = ?`, [projectId, blockerId]);

    return rows[0] ?? null;
};

const createBlocker = async (conn, projectId, { title, detail }, actor) => {
    const [result] = await conn.execute(
        `INSERT INTO project_blockers (project_id, title, detail, created_at, created_by, updated_at)
         VALUES (?, ?, ?, UTC_TIMESTAMP(3), ?, UTC_TIMESTAMP(3))`,
        [projectId, title, detail ?? null, actor]
    );

    return findBlocker(conn, projectId, result.insertId);
};

const updateBlocker = async (conn, projectId, blockerId, patch) => {
    const { clause, values } = buildAssignments(patch, { title: 'title', detail: 'detail' });
    const [result] = await conn.execute(
        `UPDATE project_blockers SET ${clause}, updated_at = UTC_TIMESTAMP(3) WHERE project_id = ? AND id = ?`,
        [...values, projectId, blockerId]
    );

    return result.affectedRows === 0 ? null : findBlocker(conn, projectId, blockerId);
};

/** Clears an open blocker; null when it is in another project or already cleared. */
const clearBlocker = async (conn, projectId, blockerId, actor) => {
    const [result] = await conn.execute(
        `UPDATE project_blockers SET cleared_at = UTC_TIMESTAMP(3), cleared_by = ?, updated_at = UTC_TIMESTAMP(3)
         WHERE project_id = ? AND id = ? AND cleared_at IS NULL`,
        [actor, projectId, blockerId]
    );

    return result.affectedRows === 0 ? null : findBlocker(conn, projectId, blockerId);
};

const listOpenBlockers = async (conn, projectId) => {
    const [rows] = await conn.execute(
        `${BLOCKER_SELECT} WHERE project_id = ? AND cleared_at IS NULL ORDER BY created_at, id`,
        [projectId]
    );

    return rows;
};

const findNote = async (conn, projectId, noteId) => {
    const [rows] = await conn.execute(`${NOTE_SELECT} WHERE project_id = ? AND id = ?`, [projectId, noteId]);

    return rows[0] ?? null;
};

const createNote = async (conn, projectId, text, actor) => {
    const [result] = await conn.execute(
        `INSERT INTO project_notes (project_id, text, created_at, updated_at, updated_by)
         VALUES (?, ?, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3), ?)`,
        [projectId, text, actor]
    );

    return findNote(conn, projectId, result.insertId);
};

const updateNote = async (conn, projectId, noteId, text, actor) => {
    const [result] = await conn.execute(
        'UPDATE project_notes SET text = ?, updated_at = UTC_TIMESTAMP(3), updated_by = ? WHERE project_id = ? AND id = ?',
        [text, actor, projectId, noteId]
    );

    return result.affectedRows === 0 ? null : findNote(conn, projectId, noteId);
};

const deleteNote = async (conn, projectId, noteId) => {
    const [result] = await conn.execute('DELETE FROM project_notes WHERE project_id = ? AND id = ?', [
        projectId,
        noteId,
    ]);

    return result.affectedRows > 0;
};

const listNotes = async (conn, projectId) => {
    const [rows] = await conn.execute(`${NOTE_SELECT} WHERE project_id = ? ${NOTE_ORDER}`, [projectId]);

    return rows;
};

const latestNote = async (conn, projectId) => {
    const [rows] = await conn.execute(`${NOTE_SELECT} WHERE project_id = ? ${NOTE_ORDER} LIMIT 1`, [projectId]);

    return rows[0] ?? null;
};

const addChange = async (conn, projectId, { kind, text, actor, source }) => {
    const [result] = await conn.execute(
        `INSERT INTO project_changes (project_id, kind, text, actor, source, created_at)
         VALUES (?, ?, ?, ?, ?, UTC_TIMESTAMP(3))`,
        [projectId, kind, text.slice(0, MAX_CHANGE_TEXT), actor, source]
    );
    const [rows] = await conn.execute(`${CHANGE_SELECT} WHERE id = ?`, [result.insertId]);

    return rows[0];
};

const listChanges = async (conn, projectId, limit) => {
    // LIMIT is not bindable through execute(); the integer is coerced, never raw input.
    const [rows] = await conn.execute(
        `${CHANGE_SELECT} WHERE project_id = ? ORDER BY created_at DESC, id DESC LIMIT ${Math.trunc(Number(limit))}`,
        [projectId]
    );

    return rows;
};

module.exports = {
    getPurpose,
    setPurpose,
    createBlocker,
    findBlocker,
    updateBlocker,
    clearBlocker,
    listOpenBlockers,
    createNote,
    findNote,
    updateNote,
    deleteNote,
    listNotes,
    latestNote,
    addChange,
    listChanges,
};
