'use strict';

const { toUtcDatetime } = require('../../lib/rhythm');
const { closesAtFor } = require('../../lib/gateClose');

/**
 * Data access for Waiting gates and their event log. Every query is scoped to
 * the owner. Instants are DATETIME(3) UTC, written from a passed `now` and read
 * back as ISO strings ending in Z. Sweeps claim rows with conditional UPDATEs,
 * so a second run changes nothing.
 */

const WARNING_HOURS = 2;
const MS_PER_HOUR = 60 * 60 * 1000;
const SERVER = 'server';

const PRESS_EVENTS = { green: 'green', hold: 'held', reject: 'rejected' };
const PRESS_OUTCOMES = { green: 'green', hold: 'held', reject: 'rejected' };

// DATE_FORMAT's %f is microseconds, so the milliseconds are spliced in by hand.
const isoInstant = (expr) =>
    `CONCAT(DATE_FORMAT(${expr}, '%Y-%m-%dT%H:%i:%s.'), LPAD(MICROSECOND(${expr}) DIV 1000, 3, '0'), 'Z')`;

const GATE_SELECT = `SELECT id, owner_id, external_id, title, area, kind, ahead, if_nothing, min_window_hours,
        ${isoInstant('opened_at')} AS opened_at, ${isoInstant('closes_at')} AS closes_at, status, outcome, reason,
        ${isoInstant('outcome_at')} AS outcome_at, ${isoInstant('warned_at')} AS warned_at,
        ${isoInstant('created_at')} AS created_at, ${isoInstant('updated_at')} AS updated_at, updated_by
     FROM waiting_gates`;

const EVENT_SELECT = `SELECT e.id, e.gate_id, g.external_id AS gate_external_id, e.kind, e.reason, e.actor,
        ${isoInstant('e.created_at')} AS created_at
     FROM waiting_gate_events e JOIN waiting_gates g ON g.id = e.gate_id`;

const toInstant = (now) => new Date(now ?? Date.now());

const findGate = async (conn, ownerId, externalId) => {
    const [rows] = await conn.execute(`${GATE_SELECT} WHERE owner_id = ? AND external_id = ?`, [ownerId, externalId]);

    return rows[0] ?? null;
};

const findGateById = async (conn, id) => {
    const [rows] = await conn.execute(`${GATE_SELECT} WHERE id = ?`, [id]);

    return rows[0];
};

const listOpenGates = async (conn, ownerId) => {
    const [rows] = await conn.execute(`${GATE_SELECT} WHERE owner_id = ? AND status = 'open' ORDER BY closes_at, id`, [
        ownerId,
    ]);

    return rows;
};

/** Logs an event on the owner's gate. Returns the event id, or null when the gate is not theirs. */
const addEvent = async (conn, ownerId, gateId, kind, { reason = null, actor, now } = {}) => {
    const [result] = await conn.execute(
        `INSERT INTO waiting_gate_events (owner_id, gate_id, kind, reason, actor, created_at)
         SELECT owner_id, id, ?, ?, ?, ? FROM waiting_gates WHERE id = ? AND owner_id = ?`,
        [kind, reason, actor, toUtcDatetime(toInstant(now)), gateId, ownerId]
    );

    return result.affectedRows === 0 ? null : result.insertId;
};

/**
 * Creates a gate and logs opened, or on a resend updates its text and logs edited.
 * A resend keeps opened_at, closes_at and the outcome.
 */
const openGate = async (conn, ownerId, externalId, fields, { actor, now, timeZone }) => {
    const openedAt = toInstant(now);
    const stamp = toUtcDatetime(openedAt);
    const existing = await findGate(conn, ownerId, externalId);
    const text = [fields.title, fields.area ?? null, fields.kind, fields.ahead, fields.ifNothing, fields.minWindowHours];

    if (existing) {
        await conn.execute(
            `UPDATE waiting_gates SET title = ?, area = ?, kind = ?, ahead = ?, if_nothing = ?, min_window_hours = ?,
                updated_at = ?, updated_by = ? WHERE id = ?`,
            [...text, stamp, actor, existing.id]
        );
        await addEvent(conn, ownerId, existing.id, 'edited', { actor, now: openedAt });

        return { row: await findGateById(conn, existing.id), created: false };
    }

    const closesAt = fields.closesAt ? new Date(fields.closesAt) : closesAtFor(openedAt, timeZone, fields.minWindowHours);
    const [result] = await conn.execute(
        `INSERT INTO waiting_gates (owner_id, external_id, title, area, kind, ahead, if_nothing, min_window_hours,
            opened_at, closes_at, status, created_at, updated_at, updated_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', ?, ?, ?)`,
        [ownerId, externalId, ...text, stamp, toUtcDatetime(closesAt), stamp, stamp, actor]
    );
    await addEvent(conn, ownerId, result.insertId, 'opened', { actor, now: openedAt });

    return { row: await findGateById(conn, result.insertId), created: true };
};

/** Updates the given title, ahead, ifNothing and closesAt. Returns the row, or null when not the owner's. */
const editGate = async (conn, ownerId, externalId, patch, { actor, now }) => {
    const existing = await findGate(conn, ownerId, externalId);
    if (!existing) return null;

    const assignments = { title: patch.title, ahead: patch.ahead, if_nothing: patch.ifNothing };
    if (patch.closesAt !== undefined) assignments.closes_at = toUtcDatetime(patch.closesAt);
    const columns = Object.keys(assignments).filter((column) => assignments[column] !== undefined);
    const instant = toInstant(now);

    await conn.execute(
        `UPDATE waiting_gates SET ${columns.map((column) => `${column} = ?`).join(', ')}, updated_at = ?, updated_by = ?
         WHERE id = ?`,
        [...columns.map((column) => assignments[column]), toUtcDatetime(instant), actor, existing.id]
    );
    await addEvent(conn, ownerId, existing.id, 'edited', { actor, now: instant });

    return findGateById(conn, existing.id);
};

/** Green and reject close the gate; hold keeps it open. Returns the row, or null when not the owner's. */
const press = async (conn, ownerId, externalId, { choice, reason = null, actor, now }) => {
    const existing = await findGate(conn, ownerId, externalId);
    if (!existing) return null;

    const instant = toInstant(now);
    const stamp = toUtcDatetime(instant);
    await conn.execute(
        `UPDATE waiting_gates SET outcome = ?, reason = ?, outcome_at = ?, status = ?, updated_at = ?, updated_by = ?
         WHERE id = ?`,
        [PRESS_OUTCOMES[choice], reason, stamp, choice === 'hold' ? 'open' : 'closed', stamp, actor, existing.id]
    );
    await addEvent(conn, ownerId, existing.id, PRESS_EVENTS[choice], { reason, actor, now: instant });

    return findGateById(conn, existing.id);
};

/** Closes the gate and leaves its outcome. Returns the row, or null when not the owner's. */
const closeGate = async (conn, ownerId, externalId, { actor, now }) => {
    const existing = await findGate(conn, ownerId, externalId);
    if (!existing) return null;

    const instant = toInstant(now);
    await conn.execute(`UPDATE waiting_gates SET status = 'closed', updated_at = ?, updated_by = ? WHERE id = ?`, [
        toUtcDatetime(instant),
        actor,
        existing.id,
    ]);
    await addEvent(conn, ownerId, existing.id, 'closed', { actor, now: instant });

    return findGateById(conn, existing.id);
};

/** Events with an id above sinceId, oldest first, and the cursor to ask from next. */
const eventsSince = async (conn, ownerId, sinceId) => {
    const [events] = await conn.execute(`${EVENT_SELECT} WHERE e.owner_id = ? AND e.id > ? ORDER BY e.id`, [
        ownerId,
        sinceId,
    ]);

    return { events, cursor: events.length > 0 ? events[events.length - 1].id : sinceId };
};

const SWEEP_OWNER = '(? IS NULL OR owner_id = ?)';

/**
 * Finds the ids matching `where`, then claims each with an UPDATE that repeats
 * the condition, so a gate another sweep claimed first is skipped.
 */
const claimGates = async (conn, ownerId, where, params, assignment, assignmentParams, kind, instant) => {
    const [candidates] = await conn.execute(`SELECT id, owner_id FROM waiting_gates WHERE ${SWEEP_OWNER} AND ${where} ORDER BY id`, [
        ownerId,
        ownerId,
        ...params,
    ]);
    const claimed = [];

    for (const { id, owner_id: gateOwner } of candidates) {
        const [result] = await conn.execute(
            `UPDATE waiting_gates SET ${assignment}, updated_at = ?, updated_by = ? WHERE id = ? AND ${where}`,
            [...assignmentParams, toUtcDatetime(instant), SERVER, id, ...params]
        );
        if (result.affectedRows === 0) continue;

        await addEvent(conn, gateOwner, id, kind, { actor: SERVER, now: instant });
        claimed.push(await findGateById(conn, id));
    }

    return claimed;
};

const OPEN_UNHELD = `status = 'open' AND outcome IS NULL`;

/** Warns once per open, unheld gate that closes within two hours. Returns the gates claimed. */
const claimWarnings = (conn, ownerId, now) => {
    const instant = toInstant(now);
    const stamp = toUtcDatetime(instant);
    const horizon = toUtcDatetime(new Date(instant.getTime() + WARNING_HOURS * MS_PER_HOUR));

    return claimGates(
        conn, ownerId, `${OPEN_UNHELD} AND warned_at IS NULL AND closes_at > ? AND closes_at <= ?`, [stamp, horizon],
        'warned_at = ?', [stamp], 'warning', instant
    );
};

/** Closes open, unheld gates past their close time as assumed. Returns the gates claimed. */
const claimAssumed = (conn, ownerId, now) => {
    const instant = toInstant(now);

    return claimGates(
        conn, ownerId, `${OPEN_UNHELD} AND closes_at <= ?`, [toUtcDatetime(instant)],
        `status = 'closed', outcome = 'assumed', outcome_at = closes_at`, [], 'assumed', instant
    );
};

module.exports = {
    findGate,
    listOpenGates,
    openGate,
    editGate,
    press,
    closeGate,
    addEvent,
    eventsSince,
    claimWarnings,
    claimAssumed,
};
