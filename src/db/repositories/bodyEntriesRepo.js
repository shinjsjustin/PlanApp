'use strict';

const { firstRow, buildAssignments } = require('./sql');

/** Data access for `body_entries`; done_on is 'YYYY-MM-DD' and pounds a number or null. */

const SELECT_SQL = "SELECT e.*, DATE_FORMAT(e.done_on, '%Y-%m-%d') AS done_on FROM body_entries e";

const UPDATABLE_COLUMNS = { doneOn: 'done_on', sets: 'sets', amount: 'amount', pounds: 'pounds' };

const NEWEST_FIRST = 'ORDER BY e.done_on DESC, e.id DESC';

// mysql2 hands DECIMAL columns back as strings.
const toEntry = (row) => ({ ...row, pounds: row.pounds === null ? null : Number(row.pounds) });

const findById = async (conn, id) => {
    const [rows] = await conn.execute(`${SELECT_SQL} WHERE e.id = ?`, [id]);
    const row = firstRow(rows);

    return row ? toEntry(row) : null;
};

const create = async (conn, { cardId, doneOn, sets, amount, measure, pounds = null, actor }) => {
    const [result] = await conn.execute(
        'INSERT INTO body_entries (card_id, done_on, sets, amount, measure, pounds, actor) VALUES (?, ?, ?, ?, ?, ?, ?)',
        [cardId, doneOn, sets, amount, measure, pounds, actor]
    );

    return findById(conn, result.insertId);
};

const listByCard = async (conn, cardId) => {
    const [rows] = await conn.execute(`${SELECT_SQL} WHERE e.card_id = ? ${NEWEST_FIRST}`, [cardId]);

    return rows.map(toEntry);
};

/** The owner's entries from `from` to `to` inclusive, each with its card_name, archived cards included. */
const listByRange = async (conn, ownerId, from, to) => {
    const [rows] = await conn.execute(
        `SELECT e.*, DATE_FORMAT(e.done_on, '%Y-%m-%d') AS done_on, c.name AS card_name
         FROM body_entries e
         JOIN body_cards c ON c.id = e.card_id
         WHERE c.owner_id = ? AND e.done_on BETWEEN ? AND ? ${NEWEST_FIRST}`,
        [ownerId, from, to]
    );

    return rows.map(toEntry);
};

/** Changes the given fields and returns the row, or null when there was no such entry. */
const update = async (conn, id, patch) => {
    const { clause, values } = buildAssignments(patch, UPDATABLE_COLUMNS);
    const [result] = await conn.execute(`UPDATE body_entries SET ${clause} WHERE id = ?`, [...values, id]);
    if (result.affectedRows === 0) return null;

    return findById(conn, id);
};

const remove = async (conn, id) => {
    const [result] = await conn.execute('DELETE FROM body_entries WHERE id = ?', [id]);

    return result.affectedRows > 0;
};

module.exports = { create, findById, listByCard, listByRange, remove, toEntry, update };
