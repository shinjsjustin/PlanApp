'use strict';

const { toUtcDatetime } = require('../../lib/rhythm');

/**
 * Data access for Waiting cards, the tray and sent batches. Every query is
 * scoped to the owner. Instants are DATETIME(3) UTC, set with UTC_TIMESTAMP(3)
 * or a passed ISO instant, and read back as ISO strings ending in Z.
 */

// DATE_FORMAT's %f is microseconds, so the milliseconds are spliced in by hand.
const isoInstant = (expr) =>
    `CONCAT(DATE_FORMAT(${expr}, '%Y-%m-%dT%H:%i:%s.'), LPAD(MICROSECOND(${expr}) DIV 1000, 3, '0'), 'Z')`;

const CARD_FIELDS = ['title', 'body', 'area', 'link', 'weight'];

const CARD_SELECT = `SELECT id, owner_id, external_id, title, body, area, link, weight, status,
        ${isoInstant('snoozed_until')} AS snoozed_until, ${isoInstant('created_at')} AS created_at,
        ${isoInstant('updated_at')} AS updated_at, updated_by, card_owner,
        DATE_FORMAT(due_date, '%Y-%m-%d') AS due_date, TIME_FORMAT(due_time, '%H:%i') AS due_time,
        time_zone, place_id, location_trigger
     FROM waiting_cards`;

const LINE_SELECT = `SELECT l.id, l.owner_id, l.card_id, c.external_id AS card_external_id, c.title,
        l.kind, l.line, l.reply_text, l.batch_id, ${isoInstant('l.created_at')} AS created_at
     FROM waiting_tray_lines l JOIN waiting_cards c ON c.id = l.card_id`;

const BATCH_SELECT = `SELECT id, owner_id, text, ${isoInstant('sent_at')} AS sent_at, sent_by,
        ${isoInstant('received_at')} AS received_at
     FROM waiting_batches`;

const getZone = async (conn, ownerId) => {
    const [rows] = await conn.execute('SELECT time_zone FROM waiting_settings WHERE owner_id = ?', [ownerId]);

    return rows[0]?.time_zone ?? null;
};

const setZone = async (conn, ownerId, timeZone) => {
    await conn.execute(
        `INSERT INTO waiting_settings (owner_id, time_zone) VALUES (?, ?)
         ON DUPLICATE KEY UPDATE time_zone = VALUES(time_zone)`,
        [ownerId, timeZone]
    );

    return timeZone;
};

const findCard = async (conn, ownerId, externalId) => {
    const [rows] = await conn.execute(`${CARD_SELECT} WHERE owner_id = ? AND external_id = ?`, [ownerId, externalId]);

    return rows[0] ?? null;
};

/**
 * Locks the card's row until the transaction ends and returns its current status, or null when it is gone.
 * Takes the primary key of a card known to exist: locking a missing key can deadlock parallel creates.
 */
const lockCardStatus = async (conn, cardId) => {
    const [rows] = await conn.execute('SELECT status FROM waiting_cards WHERE id = ? FOR UPDATE', [cardId]);

    return rows[0]?.status ?? null;
};

/** Creates or updates a card by external id. A new card starts open. */
const upsertCard = async (conn, ownerId, externalId, fields, actor) => {
    const existing = await findCard(conn, ownerId, externalId);
    const values = CARD_FIELDS.map((column) => fields[column] ?? null);

    await conn.execute(
        `INSERT INTO waiting_cards (owner_id, external_id, ${CARD_FIELDS.join(', ')}, status, created_at, updated_at, updated_by)
         VALUES (?, ?, ${CARD_FIELDS.map(() => '?').join(', ')}, 'open', UTC_TIMESTAMP(3), UTC_TIMESTAMP(3), ?)
         ON DUPLICATE KEY UPDATE ${CARD_FIELDS.map((c) => `${c} = VALUES(${c})`).join(', ')},
            updated_at = UTC_TIMESTAMP(3), updated_by = VALUES(updated_by)`,
        [ownerId, externalId, ...values, actor]
    );

    return { row: await findCard(conn, ownerId, externalId), created: !existing };
};

/** Justin's own card: external id is 'j-' plus the row id, set once the insert id is known. */
const createJustinCard = async (conn, ownerId, fields) => {
    const [result] = await conn.execute(
        `INSERT INTO waiting_cards (owner_id, external_id, title, weight, status, card_owner, due_date, due_time,
            time_zone, place_id, location_trigger, created_at, updated_at, updated_by)
         VALUES (?, UUID(), ?, 'whenever', 'open', 'justin', ?, ?, ?, ?, ?, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3), 'justin')`,
        [
            ownerId,
            fields.title,
            fields.dueDate ?? null,
            fields.dueTime ?? null,
            fields.timeZone ?? null,
            fields.placeId ?? null,
            fields.trigger ?? 'none',
        ]
    );
    await conn.execute('UPDATE waiting_cards SET external_id = ? WHERE id = ?', [`j-${result.insertId}`, result.insertId]);

    return findCard(conn, ownerId, `j-${result.insertId}`);
};

const JUSTIN_PATCH_COLUMNS = {
    title: 'title',
    dueDate: 'due_date',
    dueTime: 'due_time',
    timeZone: 'time_zone',
    placeId: 'place_id',
    trigger: 'location_trigger',
};

/** Changes only the given fields, null clearing one. Returns the card, or null when it is not the owner's justin card. */
const updateJustinCard = async (conn, ownerId, externalId, patch) => {
    const keys = Object.keys(JUSTIN_PATCH_COLUMNS).filter((key) => patch[key] !== undefined);
    const [result] = await conn.execute(
        `UPDATE waiting_cards SET ${keys.map((key) => `${JUSTIN_PATCH_COLUMNS[key]} = ?`).join(', ')}${keys.length ? ', ' : ''}
            updated_at = UTC_TIMESTAMP(3), updated_by = 'justin'
         WHERE owner_id = ? AND external_id = ? AND card_owner = 'justin'`,
        [...keys.map((key) => patch[key]), ownerId, externalId]
    );
    if (result.affectedRows === 0) return null;

    return findCard(conn, ownerId, externalId);
};

/** Returns the card, or null when the id is not the owner's. */
const closeCard = async (conn, ownerId, externalId) => {
    const [result] = await conn.execute(
        `UPDATE waiting_cards SET status = 'done', closed_at = UTC_TIMESTAMP(3), updated_at = UTC_TIMESTAMP(3)
         WHERE owner_id = ? AND external_id = ?`,
        [ownerId, externalId]
    );
    if (result.affectedRows === 0) return null;

    return findCard(conn, ownerId, externalId);
};

/** Open cards that are not snoozed past `now`, oldest first. */
const listOpenCards = async (conn, ownerId, now) => {
    const [rows] = await conn.execute(
        `${CARD_SELECT} WHERE owner_id = ? AND status = 'open'
            AND (snoozed_until IS NULL OR snoozed_until <= ?) ORDER BY created_at, id`,
        [ownerId, toUtcDatetime(now)]
    );

    return rows;
};

/** Returns the card, or null when the id is not the owner's. */
const snoozeCard = async (conn, ownerId, externalId, until, actor) => {
    const [result] = await conn.execute(
        `UPDATE waiting_cards SET snoozed_until = ?, updated_at = UTC_TIMESTAMP(3), updated_by = ?
         WHERE owner_id = ? AND external_id = ?`,
        [until === null ? null : toUtcDatetime(until), actor, ownerId, externalId]
    );
    if (result.affectedRows === 0) return null;

    return findCard(conn, ownerId, externalId);
};

/** Tray lines of the card go with it. Returns whether a row existed. */
const removeCard = async (conn, ownerId, externalId) => {
    const [result] = await conn.execute('DELETE FROM waiting_cards WHERE owner_id = ? AND external_id = ?', [
        ownerId,
        externalId,
    ]);

    return result.affectedRows > 0;
};

const findLine = async (conn, ownerId, lineId) => {
    const [rows] = await conn.execute(`${LINE_SELECT} WHERE l.owner_id = ? AND l.id = ?`, [ownerId, lineId]);

    return rows[0] ?? null;
};

/** Puts the card in the tray with a line. Returns the line, or null when the card is not the owner's. */
const addTrayLine = async (conn, ownerId, cardId, kind, line, replyText) => {
    const [cards] = await conn.execute('SELECT id FROM waiting_cards WHERE owner_id = ? AND id = ?', [ownerId, cardId]);
    if (cards.length === 0) return null;

    const [result] = await conn.execute(
        `INSERT INTO waiting_tray_lines (owner_id, card_id, kind, line, reply_text, created_at)
         VALUES (?, ?, ?, ?, ?, UTC_TIMESTAMP(3))`,
        [ownerId, cardId, kind, line, replyText ?? null]
    );
    await conn.execute("UPDATE waiting_cards SET status = 'tray' WHERE owner_id = ? AND id = ?", [ownerId, cardId]);

    return findLine(conn, ownerId, result.insertId);
};

/** Unsent lines, oldest first. */
const listTray = async (conn, ownerId) => {
    const [rows] = await conn.execute(`${LINE_SELECT} WHERE l.owner_id = ? AND l.batch_id IS NULL ORDER BY l.created_at, l.id`, [
        ownerId,
    ]);

    return rows;
};

/** Deletes an unsent line and reopens its tray card once no unsent line is left. Returns whether one was deleted. */
const undoTrayLine = async (conn, ownerId, lineId) => {
    const line = await findLine(conn, ownerId, lineId);
    if (!line) return false;

    const [result] = await conn.execute(
        'DELETE FROM waiting_tray_lines WHERE owner_id = ? AND id = ? AND batch_id IS NULL',
        [ownerId, lineId]
    );
    if (result.affectedRows === 0) return false;

    await conn.execute(
        `UPDATE waiting_cards SET status = 'open'
         WHERE owner_id = ? AND id = ? AND status = 'tray'
            AND NOT EXISTS (SELECT 1 FROM waiting_tray_lines WHERE card_id = ? AND batch_id IS NULL)`,
        [ownerId, line.card_id, line.card_id]
    );

    return true;
};

const batchLines = async (conn, batchId) => {
    const [rows] = await conn.execute(`${LINE_SELECT} WHERE l.batch_id = ? ORDER BY l.created_at, l.id`, [batchId]);

    return rows;
};

/**
 * Batches every unsent line, oldest first, joined by newlines, and marks their
 * tray cards sent; a done card stays done. Lines are claimed with a conditional UPDATE so two callers never
 * batch one line twice. Returns the batch with its lines, or null with nothing to send.
 */
const sendTray = async (conn, ownerId, sentBy, now) => {
    const unsent = await listTray(conn, ownerId);
    if (unsent.length === 0) return null;

    const [inserted] = await conn.execute(
        'INSERT INTO waiting_batches (owner_id, text, sent_at, sent_by, created_at) VALUES (?, ?, ?, ?, UTC_TIMESTAMP(3))',
        [ownerId, '', toUtcDatetime(now), sentBy]
    );
    const batchId = inserted.insertId;
    const ids = unsent.map((line) => line.id);
    await conn.execute(
        `UPDATE waiting_tray_lines SET batch_id = ?
         WHERE owner_id = ? AND batch_id IS NULL AND id IN (${ids.map(() => '?').join(', ')})`,
        [batchId, ownerId, ...ids]
    );

    const lines = await batchLines(conn, batchId);
    if (lines.length === 0) {
        await conn.execute('DELETE FROM waiting_batches WHERE id = ?', [batchId]);
        return null;
    }

    const cardIds = [...new Set(lines.map((line) => line.card_id))];
    await conn.execute(
        `UPDATE waiting_cards SET status = 'sent'
         WHERE owner_id = ? AND status = 'tray' AND id IN (${cardIds.map(() => '?').join(', ')})`,
        [ownerId, ...cardIds]
    );
    await conn.execute('UPDATE waiting_batches SET text = ? WHERE id = ?', [
        lines.map((line) => line.line).join('\n'),
        batchId,
    ]);

    const [[batch]] = await conn.execute(`${BATCH_SELECT} WHERE id = ?`, [batchId]);

    return { ...batch, lines };
};

const listUnreceivedBatches = async (conn, ownerId) => {
    const [rows] = await conn.execute(`${BATCH_SELECT} WHERE owner_id = ? AND received_at IS NULL ORDER BY sent_at, id`, [
        ownerId,
    ]);

    return Promise.all(rows.map(async (row) => ({ ...row, lines: await batchLines(conn, row.id) })));
};

/** The owner's newest batch with its lines, received or not, or null when none was sent. */
const findLastBatch = async (conn, ownerId) => {
    const [rows] = await conn.execute(`${BATCH_SELECT} WHERE owner_id = ? ORDER BY sent_at DESC, id DESC LIMIT 1`, [
        ownerId,
    ]);
    if (rows.length === 0) return null;

    return { ...rows[0], lines: await batchLines(conn, rows[0].id) };
};

/** Stamps the first receipt only. Returns the batch, or null when it is not the owner's. */
const markReceived = async (conn, ownerId, batchId, now) => {
    await conn.execute(
        'UPDATE waiting_batches SET received_at = COALESCE(received_at, ?) WHERE owner_id = ? AND id = ?',
        [toUtcDatetime(now), ownerId, batchId]
    );
    const [rows] = await conn.execute(`${BATCH_SELECT} WHERE owner_id = ? AND id = ?`, [ownerId, batchId]);
    if (rows.length === 0) return null;

    return { ...rows[0], lines: await batchLines(conn, batchId) };
};

/** Owners whose newest unsent line is at or before the cutoff. */
const ownersWithDueTray = async (conn, cutoff) => {
    const [rows] = await conn.execute(
        `SELECT owner_id FROM waiting_tray_lines WHERE batch_id IS NULL
         GROUP BY owner_id HAVING MAX(created_at) <= ? ORDER BY owner_id`,
        [toUtcDatetime(cutoff)]
    );

    return rows.map((row) => row.owner_id);
};

const OPEN_UNMOVED = `FROM reminders r
         WHERE r.owner_id = ? AND r.status = 'open'
            AND NOT EXISTS (SELECT 1 FROM waiting_cards c WHERE c.source_reminder_id = r.id)`;

/** How many of the owner's open reminders have no card yet. */
const countUnmovedReminders = async (conn, ownerId) => {
    const [rows] = await conn.execute(`SELECT COUNT(*) AS n ${OPEN_UNMOVED}`, [ownerId]);

    return rows[0].n;
};

/**
 * Copies the owner's open reminders to justin cards r-<id>, with their tags. Reminders are only read.
 * The unique source_reminder_id makes a rerun add nothing. Returns the counts of cards and links added.
 */
const copyOpenReminders = async (conn, ownerId) => {
    const [cards] = await conn.execute(
        `INSERT IGNORE INTO waiting_cards (owner_id, external_id, source_reminder_id, title, due_date, due_time,
            time_zone, alert_at, place_id, location_trigger, snoozed_until, weight, status, card_owner,
            updated_by, created_at, updated_at)
         SELECT r.owner_id, CONCAT('r-', r.id), r.id, r.title, r.due_date, r.due_time, r.time_zone, r.alert_at,
            r.place_id, r.location_trigger, r.snoozed_until, 'whenever', 'open', 'justin', 'justin',
            UTC_TIMESTAMP(3), UTC_TIMESTAMP(3)
         ${OPEN_UNMOVED}`,
        [ownerId]
    );
    const [tags] = await conn.execute(
        `INSERT IGNORE INTO waiting_card_tags (card_id, tag_id)
         SELECT c.id, l.tag_id FROM reminder_tag_links l
         JOIN waiting_cards c ON c.source_reminder_id = l.reminder_id AND c.owner_id = ?`,
        [ownerId]
    );

    return { cards: cards.affectedRows, tags: tags.affectedRows };
};

module.exports = {
    getZone,
    setZone,
    upsertCard,
    createJustinCard,
    countUnmovedReminders,
    copyOpenReminders,
    updateJustinCard,
    closeCard,
    findCard,
    lockCardStatus,
    listOpenCards,
    snoozeCard,
    removeCard,
    addTrayLine,
    listTray,
    undoTrayLine,
    sendTray,
    listUnreceivedBatches,
    findLastBatch,
    markReceived,
    ownersWithDueTray,
};
