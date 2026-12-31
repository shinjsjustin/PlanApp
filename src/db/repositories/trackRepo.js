'use strict';

const waitingRepo = require('./waitingRepo');
const { localToday } = require('../../lib/localDate');
const { isPastDeadline } = require('../../lib/track');

/**
 * Data access for Track: a mirror card is a waiting card with source_todo_id
 * set, and it is live until its status is 'done'. Every query is scoped to the owner.
 */

const DEFAULT_ZONE = 'America/Los_Angeles';

const LIVE_MIRROR = "c.source_todo_id IS NOT NULL AND c.status <> 'done'";

const TODO_PROJECT = `t.id AS todo_id, t.text, p.id AS project_id, p.title AS project_title, p.color AS project_color`;

const COMPLETE = 'complete';

/**
 * Open to-dos in a project's Frontier, own then linked, that no live mirror tracks.
 * Own means in the is_frontier sequence; linked means frontier_position set elsewhere,
 * including a to-do with no sequence, so the join on sequences is a LEFT JOIN.
 */
const listTray = async (conn, ownerId) => {
    const [rows] = await conn.execute(
        `SELECT ${TODO_PROJECT}
         FROM todos t
         JOIN projects p ON p.id = t.project_id
         LEFT JOIN sequences s ON s.id = t.sequence_id
         WHERE p.owner_id = ? AND t.status <> ?
            AND (s.is_frontier = 1 OR t.frontier_position IS NOT NULL)
            AND NOT EXISTS (SELECT 1 FROM waiting_cards c WHERE c.source_todo_id = t.id AND c.status <> 'done')
         ORDER BY p.title, p.id, (COALESCE(s.is_frontier, 0) <> 1), IF(s.is_frontier = 1, t.position, t.frontier_position), t.id`,
        [ownerId, COMPLETE]
    );

    return rows;
};

const listTracked = async (conn, ownerId) => {
    const [rows] = await conn.execute(
        `SELECT c.external_id, ${TODO_PROJECT},
            CONCAT(DATE_FORMAT(c.tracked_at, '%Y-%m-%dT%H:%i:%s.'), LPAD(MICROSECOND(c.tracked_at) DIV 1000, 3, '0'), 'Z') AS tracked_at,
            DATE_FORMAT(c.due_date, '%Y-%m-%d') AS due_date
         FROM waiting_cards c
         JOIN todos t ON t.id = c.source_todo_id
         JOIN projects p ON p.id = t.project_id
         WHERE c.owner_id = ? AND ${LIVE_MIRROR}
         ORDER BY c.due_date, c.id`,
        [ownerId]
    );

    return rows;
};

/** The owner's mirror card by external id, or null for a missing or non-mirror card. */
const findMirror = async (conn, ownerId, externalId) => {
    const card = await waitingRepo.findCard(conn, ownerId, externalId);
    if (!card) return null;
    const [rows] = await conn.execute('SELECT 1 FROM waiting_cards WHERE id = ? AND source_todo_id IS NOT NULL', [card.id]);

    return rows.length > 0 ? card : null;
};

const findOpenMirrorByTodo = async (conn, ownerId, todoId) => {
    const [rows] = await conn.execute(
        `SELECT c.external_id FROM waiting_cards c
         WHERE c.owner_id = ? AND c.source_todo_id = ? AND ${LIVE_MIRROR} ORDER BY c.id LIMIT 1`,
        [ownerId, todoId]
    );

    return rows.length > 0 ? waitingRepo.findCard(conn, ownerId, rows[0].external_id) : null;
};

const createMirror = async (conn, ownerId, { todoId, title, deadline, timeZone }) => {
    const card = await waitingRepo.createJustinCard(conn, ownerId, { title, dueDate: deadline, timeZone });
    await conn.execute('UPDATE waiting_cards SET source_todo_id = ?, tracked_at = UTC_TIMESTAMP(3) WHERE id = ?', [
        todoId,
        card.id,
    ]);

    return waitingRepo.findCard(conn, ownerId, card.external_id);
};

const closeMirrorsOfTodo = async (conn, todoId) => {
    await conn.execute(
        `UPDATE waiting_cards c SET c.status = 'done', c.closed_at = UTC_TIMESTAMP(3), c.updated_at = UTC_TIMESTAMP(3)
         WHERE c.source_todo_id = ? AND c.status <> 'done'`,
        [todoId]
    );
};

/**
 * Settles live mirrors whose deadline is before today in the card's own zone,
 * for one owner or, with null, every owner: an unanswered (open) one is deleted,
 * an answered (tray or sent) one is closed so its lines still reach Bourne.
 * Returns how many were settled either way.
 */
const popExpired = async (conn, ownerId, now) => {
    const [rows] = await conn.execute(
        `SELECT c.id, c.time_zone, DATE_FORMAT(c.due_date, '%Y-%m-%d') AS due_date
         FROM waiting_cards c
         WHERE ${LIVE_MIRROR} AND c.due_date IS NOT NULL AND (? IS NULL OR c.owner_id = ?)`,
        [ownerId, ownerId]
    );
    const expired = rows.filter((row) => isPastDeadline(row.due_date, localToday(row.time_zone ?? DEFAULT_ZONE, now)));
    if (expired.length === 0) return 0;

    const ids = expired.map((row) => row.id);
    const inIds = `id IN (${ids.map(() => '?').join(', ')})`;
    // The status is tested in the DELETE itself, so a reply landing since the SELECT is not lost.
    const [deleted] = await conn.execute(`DELETE FROM waiting_cards WHERE ${inIds} AND status = 'open'`, ids);
    const [closed] = await conn.execute(
        `UPDATE waiting_cards SET status = 'done', closed_at = UTC_TIMESTAMP(3), updated_at = UTC_TIMESTAMP(3)
         WHERE ${inIds} AND status IN ('tray', 'sent')`,
        ids
    );

    return deleted.affectedRows + closed.affectedRows;
};

module.exports = {
    listTray,
    listTracked,
    findMirror,
    findOpenMirrorByTodo,
    createMirror,
    closeMirrorsOfTodo,
    popExpired,
};
