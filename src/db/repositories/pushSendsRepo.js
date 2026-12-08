'use strict';

/** Data access for `waiting_push_sends`: one row per push already claimed, so a restart never repeats it. */

const UTC_FORMAT = "'%Y-%m-%dT%H:%i:%sZ'";
const utcInstant = (column) => `DATE_FORMAT(c.${column}, ${UTC_FORMAT}) AS ${column}`;

/** Open justin cards of every owner that have a date, alert or snooze. Card instants are stored in UTC. */
const listCardCandidates = async (conn) => {
    const [rows] = await conn.execute(
        `SELECT c.id, c.owner_id, c.title, COALESCE(c.time_zone, ws.time_zone, 'UTC') AS time_zone, c.due_time,
                DATE_FORMAT(c.due_date, '%Y-%m-%d') AS due_date,
                ${utcInstant('alert_at')}, ${utcInstant('snoozed_until')}, ${utcInstant('created_at')},
                pl.name AS place_name
         FROM waiting_cards c
         LEFT JOIN places pl ON pl.id = c.place_id
         LEFT JOIN waiting_settings ws ON ws.owner_id = c.owner_id
         WHERE c.status = 'open' AND c.card_owner = 'justin'
           AND (c.alert_at IS NOT NULL OR c.due_date IS NOT NULL OR c.snoozed_until IS NOT NULL)`
    );

    return rows;
};

/** True only when this call recorded the send, so exactly one caller goes on to push it. */
const claimCard = async (conn, { cardId, kind, dueAt }) => {
    const [result] = await conn.execute(
        'INSERT IGNORE INTO waiting_push_sends (card_id, kind, due_at) VALUES (?, ?, ?)',
        [cardId, kind, dueAt.toISOString().slice(0, 19).replace('T', ' ')]
    );

    return result.affectedRows === 1;
};

module.exports = { listCardCandidates, claimCard };
