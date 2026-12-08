'use strict';

const { z } = require('zod');
const { externalIdSchema } = require('./rhythm');

/**
 * Waiting on you: validation of incoming cards, gates and presses, the tray line
 * text, card ordering and the wire shape of stored rows.
 */

const WEIGHTS = ['urgent', 'week', 'whenever'];
const GATE_KINDS = ['game_plan', 'plan', 'problem_phase', 'content'];
const CHOICES = ['green', 'hold', 'reject'];
const MAX_TITLE = 150;
const MAX_BODY = 2000;
const MAX_AREA = 60;
const MAX_LINK = 500;
const MAX_GATE_TEXT = 1000;
const MAX_WINDOW_HOURS = 168;
const MAX_REASON = 500;
const MAX_REPLY = 2000;
const MAX_JUSTIN_TITLE = 500;
const MAX_TAG = 32;
const TRIGGERS = ['none', 'arrive', 'leave'];

const text = (field, max) =>
    z
        .string({ error: `${field} is required` })
        .trim()
        .min(1, `${field} is required`)
        .max(max, `${field} must be at most ${max} characters`);

const instantSchema = (field) =>
    z.iso.datetime({ offset: true, error: `${field} must be an ISO instant with Z or an offset` });

const linkSchema = z
    .string({ error: 'link must be a string' })
    .max(MAX_LINK, `link must be at most ${MAX_LINK} characters`)
    .refine((value) => /^https?:\/\//i.test(value) && URL.canParse(value), 'link must be an http(s) link');

const cardPutSchema = z.strictObject({
    title: text('title', MAX_TITLE),
    body: z.string({ error: 'body must be a string' }).max(MAX_BODY, `body must be at most ${MAX_BODY} characters`).nullable().default(null),
    area: z.string({ error: 'area must be a string' }).max(MAX_AREA, `area must be at most ${MAX_AREA} characters`).nullable().default(null),
    link: linkSchema.nullable().default(null),
    weight: z.enum(WEIGHTS, { error: `weight must be one of ${WEIGHTS.join(', ')}` }),
});

const dateSchema = z.iso.date({ error: 'dueDate must be a YYYY-MM-DD date' });
const timeSchema = z.iso.time({ precision: -1, error: 'dueTime must be HH:MM' });

const justinCardFields = {
    title: text('title', MAX_JUSTIN_TITLE),
    dueDate: dateSchema,
    dueTime: timeSchema,
    placeId: z.number({ error: 'placeId must be a number' }).int().positive('placeId must be positive'),
    trigger: z.enum(TRIGGERS, { error: `trigger must be one of ${TRIGGERS.join(', ')}` }),
    tags: z.array(text('tag', MAX_TAG)),
};

const needsDateForTime = [(card) => !card.dueTime || card.dueDate, { message: 'dueTime requires dueDate', path: ['dueTime'] }];

const justinCardSchema = z
    .strictObject({
        title: justinCardFields.title,
        dueDate: justinCardFields.dueDate.optional(),
        dueTime: justinCardFields.dueTime.optional(),
        placeId: justinCardFields.placeId.optional(),
        trigger: justinCardFields.trigger.optional(),
        tags: justinCardFields.tags.optional(),
    })
    .refine(...needsDateForTime);

// null clears a date, time or place.
const justinCardPatchSchema = z
    .strictObject({
        title: justinCardFields.title.optional(),
        dueDate: justinCardFields.dueDate.nullable().optional(),
        dueTime: justinCardFields.dueTime.nullable().optional(),
        placeId: justinCardFields.placeId.nullable().optional(),
        trigger: justinCardFields.trigger.optional(),
        tags: justinCardFields.tags.optional(),
    })
    // A patch may set dueTime alone (the stored date counts); the route checks the merged card.
    .refine((patch) => !(patch.dueTime && patch.dueDate === null), {
        message: 'dueTime requires dueDate',
        path: ['dueTime'],
    });

const gateTitle = text('title', MAX_TITLE);
const gateAhead = text('ahead', MAX_GATE_TEXT);
const gateIfNothing = text('ifNothing', MAX_GATE_TEXT);

const gatePutSchema = z.strictObject({
    title: gateTitle,
    area: z.string({ error: 'area must be a string' }).max(MAX_AREA, `area must be at most ${MAX_AREA} characters`).nullable().default(null),
    kind: z.enum(GATE_KINDS, { error: `kind must be one of ${GATE_KINDS.join(', ')}` }),
    ahead: gateAhead,
    ifNothing: gateIfNothing,
    minWindowHours: z
        .number({ error: 'minWindowHours must be a number' })
        .int('minWindowHours must be a whole number')
        .min(0, 'minWindowHours must be at least 0')
        .max(MAX_WINDOW_HOURS, `minWindowHours must be at most ${MAX_WINDOW_HOURS}`)
        .default(0),
    closesAt: instantSchema('closesAt').optional(),
});

const gatePatchSchema = z
    .strictObject({
        title: gateTitle.optional(),
        ahead: gateAhead.optional(),
        ifNothing: gateIfNothing.optional(),
        closesAt: instantSchema('closesAt').optional(),
    })
    .refine((patch) => Object.keys(patch).length > 0, 'at least one of title, ahead, ifNothing, closesAt is required');

const pressSchema = z
    .strictObject({
        choice: z.enum(CHOICES, { error: `choice must be one of ${CHOICES.join(', ')}` }),
        reason: text('reason', MAX_REASON).optional(),
    })
    .refine((press) => press.choice !== 'reject' || press.reason !== undefined, {
        message: 'reason is required to reject',
        path: ['reason'],
    });

const replySchema = z.strictObject({ text: text('text', MAX_REPLY) });

const laterSchema = z.strictObject({ until: instantSchema('until') });

const isTimeZone = (value) => {
    try {
        new Intl.DateTimeFormat('en-US', { timeZone: value });
        return true;
    } catch {
        return false;
    }
};

const settingsSchema = z.strictObject({
    timeZone: z.string({ error: 'timeZone must be a string' }).refine(isTimeZone, 'timeZone is not a valid time zone'),
});

const sinceSchema = z.strictObject({
    since: z
        .string({ error: 'since must be a non-negative integer' })
        .regex(/^\d+$/, 'since must be a non-negative integer')
        .transform(Number)
        .refine(Number.isSafeInteger, 'since is too large')
        .default(0),
});

const trayLine = (kind, card, replyText) =>
    kind === 'done' ? `Done: ${card.id} "${card.title}"` : `Reply on ${card.id} "${card.title}": ${replyText}`;

const sortCards = (cards) =>
    [...cards].sort(
        (a, b) =>
            WEIGHTS.indexOf(a.weight) - WEIGHTS.indexOf(b.weight) || Date.parse(a.createdAt) - Date.parse(b.createdAt)
    );

const toCard = (row, tags = []) => ({
    id: row.external_id,
    title: row.title,
    body: row.body ?? null,
    area: row.area ?? null,
    link: row.link ?? null,
    weight: row.weight,
    status: row.status,
    snoozedUntil: row.snoozed_until ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    updatedBy: row.updated_by,
    owner: row.card_owner,
    dueDate: row.due_date ?? null,
    dueTime: row.due_time ?? null,
    timeZone: row.time_zone ?? null,
    placeId: row.place_id ?? null,
    trigger: row.location_trigger,
    tags,
});

// card_external_id and title come from the joined card.
const toTrayLine = (row) => ({
    id: row.id,
    cardId: row.card_external_id,
    kind: row.kind,
    title: row.title,
    replyText: row.reply_text ?? null,
    line: row.line,
    createdAt: row.created_at,
});

const toGate = (row) => ({
    id: row.external_id,
    title: row.title,
    area: row.area ?? null,
    kind: row.kind,
    ahead: row.ahead,
    ifNothing: row.if_nothing,
    minWindowHours: row.min_window_hours,
    openedAt: row.opened_at,
    closesAt: row.closes_at,
    status: row.status,
    outcome: row.outcome ?? null,
    reason: row.reason ?? null,
    outcomeAt: row.outcome_at ?? null,
});

// gate_external_id comes from the joined gate.
const toEvent = (row) => ({
    id: row.id,
    gateId: row.gate_external_id,
    kind: row.kind,
    reason: row.reason ?? null,
    actor: row.actor,
    createdAt: row.created_at,
});

const toBatch = (row, lines = []) => ({
    id: row.id,
    text: row.text,
    lines,
    sentAt: row.sent_at,
    sentBy: row.sent_by,
    receivedAt: row.received_at ?? null,
});

module.exports = {
    WEIGHTS,
    GATE_KINDS,
    externalIdSchema,
    cardPutSchema,
    justinCardSchema,
    justinCardPatchSchema,
    gatePutSchema,
    gatePatchSchema,
    pressSchema,
    replySchema,
    laterSchema,
    settingsSchema,
    sinceSchema,
    trayLine,
    sortCards,
    toCard,
    toTrayLine,
    toGate,
    toEvent,
    toBatch,
};
