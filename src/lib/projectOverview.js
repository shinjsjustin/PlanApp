'use strict';

const { z } = require('zod');

const { badRequest } = require('./httpError');
const { dateKeyOfTitle } = require('./sequenceDate');

/**
 * Project overview: validation of incoming purpose, blockers, notes, change
 * posts and change-log queries, the actor header, and the wire shape of rows.
 */

const ACTORS = ['justin', 'bourne'];
const DEFAULT_ACTOR = 'justin';
const ACTOR_HEADER = 'X-Actor';
const MAX_PURPOSE = 2000;
const MAX_BLOCKER_TITLE = 80;
const MAX_BLOCKER_DETAIL = 2000;
const MAX_NOTE = 20000;
const MAX_CHANGE_TEXT = 300;
const MAX_SOURCE = 40;
const DEFAULT_SOURCE = 'api';
const MAX_LIMIT = 100;
const DEFAULT_LIMIT = 50;
const FRONTIER_TITLE = /^frontier\s/i;

const blockerTitle = z
    .string({ error: 'title is required' })
    .trim()
    .min(1, 'title is required')
    .max(MAX_BLOCKER_TITLE, `title must be at most ${MAX_BLOCKER_TITLE} characters`);

const blockerDetail = z
    .string({ error: 'detail must be a string' })
    .max(MAX_BLOCKER_DETAIL, `detail must be at most ${MAX_BLOCKER_DETAIL} characters`);

const purposeSchema = z.strictObject({
    purpose: z
        .string({ error: 'purpose must be a string' })
        .max(MAX_PURPOSE, `purpose must be at most ${MAX_PURPOSE} characters`),
});

const blockerCreateSchema = z.strictObject({
    title: blockerTitle,
    detail: blockerDetail.nullable(),
});

const blockerPatchSchema = z
    .strictObject({
        title: blockerTitle.optional(),
        detail: blockerDetail.nullable().optional(),
    })
    .refine((patch) => Object.keys(patch).length > 0, 'at least one of title, detail is required');

const noteSchema = z.strictObject({
    text: z
        .string({ error: 'text is required' })
        .trim()
        .min(1, 'text is required')
        .max(MAX_NOTE, `text must be at most ${MAX_NOTE} characters`),
});

const changePostSchema = z.strictObject({
    text: z
        .string({ error: 'text is required' })
        .trim()
        .min(1, 'text is required')
        .max(MAX_CHANGE_TEXT, `text must be at most ${MAX_CHANGE_TEXT} characters`),
    source: z
        .string({ error: 'source must be a string' })
        .regex(new RegExp(`^[a-z0-9-]{1,${MAX_SOURCE}}$`), `source must be 1-${MAX_SOURCE} characters of a-z, 0-9 and -`)
        .default(DEFAULT_SOURCE),
});

const changesQuerySchema = z.strictObject({
    limit: z
        .string({ error: 'limit must be a number' })
        .regex(/^\d+$/, 'limit must be a whole number')
        .transform(Number)
        .refine((n) => n >= 1 && n <= MAX_LIMIT, `limit must be between 1 and ${MAX_LIMIT}`)
        .default(DEFAULT_LIMIT),
});

const actorOf = (req) => {
    const header = req.get(ACTOR_HEADER);
    if (header === undefined) return DEFAULT_ACTOR;
    if (!ACTORS.includes(header)) throw badRequest(`${ACTOR_HEADER} must be one of ${ACTORS.join(', ')}`);
    return header;
};

// The newest dated "Frontier ..." sequence; equal dates go to the higher id.
const newestFrontier = (rows, today) => {
    const best = rows.reduce((found, row) => {
        if (!FRONTIER_TITLE.test(row.title)) return found;
        const date = dateKeyOfTitle(row.title, today);
        if (!date) return found;
        const isNewer = !found || date > found.date || (date === found.date && row.id > found.id);
        return isNewer ? { id: row.id, date } : found;
    }, null);
    return best ? best.id : null;
};

const toBlocker = (row) => ({
    id: row.id,
    title: row.title,
    detail: row.detail ?? null,
    createdAt: row.created_at,
    createdBy: row.created_by,
    updatedAt: row.updated_at,
});

const toNote = (row) => ({
    id: row.id,
    text: row.text,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    updatedBy: row.updated_by,
});

const toChange = (row) => ({
    id: row.id,
    kind: row.kind,
    text: row.text,
    actor: row.actor,
    source: row.source,
    createdAt: row.created_at,
});

module.exports = {
    purposeSchema,
    blockerCreateSchema,
    blockerPatchSchema,
    noteSchema,
    changePostSchema,
    changesQuerySchema,
    actorOf,
    newestFrontier,
    toBlocker,
    toNote,
    toChange,
};
