'use strict';

const { firstRow, buildAssignments } = require('./sql');
const { toEntry } = require('./bodyEntriesRepo');
const { AREAS } = require('../../lib/bodyAreas');

/**
 * Data access for `body_cards` and `body_card_muscles`. Every card read carries its
 * `main` and `secondary` areas, `last_done_on` over all its entries, and `last_entry`:
 * the newest entry (done_on, then id) logged in the card's current measure, or null.
 */

const UPDATABLE_COLUMNS = { name: 'name', measure: 'measure' };

/** Reads the cards matching `where`, in a fixed number of queries however many there are. */
const selectCards = async (conn, where, params) => {
    const [cards] = await conn.execute(
        `SELECT c.*, (
             SELECT DATE_FORMAT(MAX(d.done_on), '%Y-%m-%d') FROM body_entries d WHERE d.card_id = c.id
         ) AS last_done_on
         FROM body_cards c WHERE ${where} ORDER BY c.id`,
        params
    );
    if (cards.length === 0) return [];

    const [muscles] = await conn.execute(
        `SELECT m.card_id, m.area, m.role FROM body_card_muscles m
         JOIN body_cards c ON c.id = m.card_id
         WHERE ${where}`,
        params
    );
    const [entries] = await conn.execute(
        `SELECT e.*, DATE_FORMAT(e.done_on, '%Y-%m-%d') AS done_on
         FROM body_cards c
         JOIN body_entries e ON e.id = (
             SELECT l.id FROM body_entries l WHERE l.card_id = c.id AND l.measure = c.measure
             ORDER BY l.done_on DESC, l.id DESC LIMIT 1
         )
         WHERE ${where}`,
        params
    );

    const lastEntries = new Map(entries.map((row) => [row.card_id, toEntry(row)]));
    const areasOf = (cardId, role) => {
        const worked = new Set(
            muscles.filter((m) => m.card_id === cardId && m.role === role).map((m) => m.area)
        );
        return AREAS.map(({ area }) => area).filter((area) => worked.has(area));
    };

    return cards.map((card) => ({
        ...card,
        main: areasOf(card.id, 'main'),
        secondary: areasOf(card.id, 'secondary'),
        last_entry: lastEntries.get(card.id) ?? null,
    }));
};

const findById = async (conn, id) => firstRow(await selectCards(conn, 'c.id = ?', [id]));

/** Active and archived cards. */
const listByOwner = (conn, ownerId) => selectCards(conn, 'c.owner_id = ?', [ownerId]);

const insertMuscles = async (conn, cardId, main, secondary) => {
    const rows = [
        ...main.map((area) => [cardId, area, 'main']),
        ...secondary.map((area) => [cardId, area, 'secondary']),
    ];
    if (rows.length === 0) return;

    await conn.execute(
        `INSERT INTO body_card_muscles (card_id, area, role) VALUES ${rows.map(() => '(?, ?, ?)').join(', ')}`,
        rows.flat()
    );
};

const create = async (conn, { ownerId, starterKey = null, name, measure, main = [], secondary = [] }) => {
    const [result] = await conn.execute(
        'INSERT INTO body_cards (owner_id, starter_key, name, measure) VALUES (?, ?, ?, ?)',
        [ownerId, starterKey, name, measure]
    );
    await insertMuscles(conn, result.insertId, main, secondary);

    return findById(conn, result.insertId);
};

/**
 * Changes name and measure, and replaces all muscles when `main` or `secondary` is given.
 * Returns the card, or null when there was no such card.
 */
const update = async (conn, id, patch) => {
    const { main, secondary } = patch;
    const hasMuscles = main !== undefined || secondary !== undefined;
    const hasColumns = Object.keys(UPDATABLE_COLUMNS).some((key) => patch[key] !== undefined);

    if (hasColumns || !hasMuscles) {
        const { clause, values } = buildAssignments(patch, UPDATABLE_COLUMNS);
        await conn.execute(`UPDATE body_cards SET ${clause} WHERE id = ?`, [...values, id]);
    }

    const card = await findById(conn, id);
    if (!card || !hasMuscles) return card;

    await conn.execute('DELETE FROM body_card_muscles WHERE card_id = ?', [id]);
    await insertMuscles(conn, id, main ?? [], secondary ?? []);

    return findById(conn, id);
};

const setArchived = async (conn, id, isArchived) => {
    await conn.execute(
        `UPDATE body_cards SET archived_at = ${isArchived ? 'CURRENT_TIMESTAMP' : 'NULL'} WHERE id = ?`,
        [id]
    );

    return findById(conn, id);
};

/** Every card's name and starter_key, archived included, for the starter seed. */
const listIdentitiesByOwner = async (conn, ownerId) => {
    const [rows] = await conn.execute('SELECT name, starter_key FROM body_cards WHERE owner_id = ?', [ownerId]);

    return rows;
};

module.exports = { create, findById, listByOwner, listIdentitiesByOwner, setArchived, update };
