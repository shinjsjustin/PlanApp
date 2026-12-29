'use strict';

const { z } = require('zod');

const { AREAS, MEASURES } = require('./bodyAreas');
const { daysSinceDone } = require('./bodyStatus');
const { isDateKey } = require('./localDate');

/** Request schemas and wire shapes for exercise cards and their entries. */

const MAX_NAME = 100;
// The column limits: int unsigned and decimal(6,2).
const MAX_COUNT = 4294967295;
const MAX_POUNDS = 9999.99;

const areaList = (field) =>
    z.array(z.enum(AREAS.map(({ area }) => area), { error: `${field} has an unknown area` }), {
        error: `${field} must be a list of areas`,
    });

const fieldSchemas = {
    name: z
        .string({ error: 'name is required' })
        .trim()
        .min(1, 'name is required')
        .max(MAX_NAME, `name must be at most ${MAX_NAME} characters`),
    measure: z.enum(MEASURES, { error: `measure must be one of: ${MEASURES.join(', ')}` }),
    main: areaList('main').min(1, 'main needs at least one area'),
    secondary: areaList('secondary'),
};

const listsNoAreaTwice = ({ main = [], secondary = [] }) => {
    const areas = [...main, ...secondary];

    return new Set(areas).size === areas.length;
};

const REPEATED_AREA = { message: 'an area may be listed only once' };

const createSchema = z.strictObject(fieldSchemas).refine(listsNoAreaTwice, REPEATED_AREA);

const patchSchema = z
    .strictObject(fieldSchemas)
    .partial()
    .refine((body) => Object.keys(body).length > 0, { message: 'at least one field is required' })
    .refine((body) => (body.main === undefined) === (body.secondary === undefined), {
        message: 'main and secondary must be changed together',
    })
    .refine(listsNoAreaTwice, REPEATED_AREA);

const countOf = (field) =>
    z
        .number({ error: `${field} must be a number` })
        .int(`${field} must be a whole number`)
        .positive(`${field} must be positive`)
        .max(MAX_COUNT, `${field} is too large`);

const poundsSchema = z
    .number({ error: 'pounds must be a number or null' })
    .min(0, 'pounds must not be negative')
    .max(MAX_POUNDS, `pounds must be at most ${MAX_POUNDS}`)
    .nullable();

const dateKey = (field) =>
    z.string({ error: `${field} must be a date` }).refine(isDateKey, `${field} must be a YYYY-MM-DD date`);

const entryFields = { sets: countOf('sets'), amount: countOf('amount'), pounds: poundsSchema.optional() };

// An entry cannot be dated after the caller's today, so these are built per request.
const doneOnSchema = (today) => dateKey('on').refine((value) => value <= today, 'on must not be in the future');

const entryCreateSchema = (today) => z.strictObject({ ...entryFields, on: doneOnSchema(today).optional() });

// `measure` and `actor` are fixed when logged, so strictness refuses them here.
const entryPatchSchema = (today) =>
    z
        .strictObject({ ...entryFields, on: doneOnSchema(today) })
        .partial()
        .refine((body) => Object.keys(body).length > 0, { message: 'at least one field is required' });

const rangeSchema = z
    .object({ from: dateKey('from'), to: dateKey('to') })
    .refine(({ from, to }) => from <= to, { message: 'from must not be after to' });

const toBodyEntry = (row, cardName = row.card_name) => ({
    id: row.id,
    cardId: row.card_id,
    cardName,
    doneOn: row.done_on,
    sets: row.sets,
    amount: row.amount,
    measure: row.measure,
    pounds: row.pounds,
    actor: row.actor,
});

const toLast = (entry) =>
    entry && { sets: entry.sets, amount: entry.amount, pounds: entry.pounds, doneOn: entry.done_on };

const toCard = (row, today) => ({
    id: row.id,
    name: row.name,
    measure: row.measure,
    main: row.main,
    secondary: row.secondary,
    archivedAt: row.archived_at?.toISOString() ?? null,
    daysSince: row.last_done_on === null ? null : daysSinceDone(row.last_done_on, today),
    last: toLast(row.last_entry),
});

module.exports = {
    createSchema,
    entryCreateSchema,
    entryPatchSchema,
    patchSchema,
    rangeSchema,
    toBodyEntry,
    toCard,
};
