'use strict';

const { z } = require('zod');

const { AREAS, MEASURES } = require('./bodyAreas');
const { daysBetween } = require('./bodyStatus');

/** Request schemas and wire shape for exercise cards. */

const MAX_NAME = 100;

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

const toLast = (entry) =>
    entry && { sets: entry.sets, amount: entry.amount, pounds: entry.pounds, doneOn: entry.done_on };

const toCard = (row, today) => ({
    id: row.id,
    name: row.name,
    measure: row.measure,
    main: row.main,
    secondary: row.secondary,
    archivedAt: row.archived_at?.toISOString() ?? null,
    daysSince: row.last_done_on === null ? null : daysBetween(row.last_done_on, today),
    last: toLast(row.last_entry),
});

module.exports = { createSchema, patchSchema, toCard };
