'use strict';

const { ZodError } = require('zod');

const {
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
} = require('../../src/lib/projectOverview');

const rejects = (schema, value) => expect(() => schema.parse(value)).toThrow(ZodError);

describe('purposeSchema', () => {
    test.each([{ purpose: '' }, { purpose: 'Ship it' }, { purpose: 'x'.repeat(2000) }])('accepts %p', (v) => {
        expect(purposeSchema.parse(v)).toEqual(v);
    });
    test.each([{ purpose: 'x'.repeat(2001) }, {}, { purpose: 5 }, { purpose: null }, { purpose: 'a', extra: 1 }, 'a'])(
        'rejects %p',
        (v) => rejects(purposeSchema, v)
    );
});

describe('blockerCreateSchema', () => {
    test('trims the title and keeps detail', () => {
        expect(blockerCreateSchema.parse({ title: '  Waiting on API  ', detail: 'x'.repeat(2000) })).toEqual({
            title: 'Waiting on API',
            detail: 'x'.repeat(2000),
        });
    });
    test('accepts null detail', () => {
        expect(blockerCreateSchema.parse({ title: 'a'.repeat(80), detail: null }).detail).toBeNull();
    });
    test.each([
        { title: '   ', detail: null },
        { title: '', detail: null },
        { title: 'a'.repeat(81), detail: null },
        { title: 'ok', detail: 'x'.repeat(2001) },
        { title: 'ok' },
        { title: 'ok', detail: null, extra: true },
        { detail: null },
    ])('rejects %p', (v) => rejects(blockerCreateSchema, v));
});

describe('blockerPatchSchema', () => {
    test.each([{ title: ' New ' }, { detail: null }, { detail: 'd' }, { title: 'a', detail: 'b' }])('accepts %p', (v) => {
        expect(() => blockerPatchSchema.parse(v)).not.toThrow();
    });
    test('trims the title', () => {
        expect(blockerPatchSchema.parse({ title: ' New ' })).toEqual({ title: 'New' });
    });
    test.each([{}, { title: '  ' }, { title: 'a'.repeat(81) }, { detail: 'x'.repeat(2001) }, { other: 1 }, { title: 'a', other: 1 }])(
        'rejects %p',
        (v) => rejects(blockerPatchSchema, v)
    );
});

describe('noteSchema', () => {
    test('trims and accepts the limit', () => {
        expect(noteSchema.parse({ text: ' hi ' })).toEqual({ text: 'hi' });
        expect(noteSchema.parse({ text: 'x'.repeat(20000) }).text).toHaveLength(20000);
    });
    test.each([{ text: '  ' }, { text: 'x'.repeat(20001) }, {}, { text: 'a', extra: 1 }, { text: 3 }])('rejects %p', (v) =>
        rejects(noteSchema, v)
    );
});

describe('changePostSchema', () => {
    test('defaults source to api', () => {
        expect(changePostSchema.parse({ text: ' shipped ' })).toEqual({ text: 'shipped', source: 'api' });
    });
    test.each(['a', 'my-bot-2', 'x'.repeat(40)])('accepts source %p', (source) => {
        expect(changePostSchema.parse({ text: 't', source }).source).toBe(source);
    });
    test('accepts 300 characters', () => {
        expect(changePostSchema.parse({ text: 'x'.repeat(300) }).text).toHaveLength(300);
    });
    test.each([
        { text: '' },
        { text: '   ' },
        { text: 'x'.repeat(301) },
        { text: 't', source: '' },
        { text: 't', source: 'x'.repeat(41) },
        { text: 't', source: 'Bad' },
        { text: 't', source: 'has space' },
        { text: 't', source: 'a_b' },
        { text: 't', source: 5 },
        { text: 't', extra: 1 },
        {},
    ])('rejects %p', (v) => rejects(changePostSchema, v));
});

describe('changesQuerySchema', () => {
    test('defaults limit to 50', () => {
        expect(changesQuerySchema.parse({})).toEqual({ limit: 50 });
    });
    test.each([
        ['1', 1],
        ['100', 100],
        ['25', 25],
    ])('parses limit %p', (raw, n) => {
        expect(changesQuerySchema.parse({ limit: raw })).toEqual({ limit: n });
    });
    test.each(['0', '101', '-1', '1.5', 'abc', '', ' 5', '1e1', 5, ['5']])('rejects limit %p', (limit) =>
        rejects(changesQuerySchema, { limit })
    );
    test('rejects unknown keys', () => rejects(changesQuerySchema, { limit: '5', page: '2' }));
});

describe('actorOf', () => {
    const req = (value) => ({ get: (name) => (name.toLowerCase() === 'x-actor' ? value : undefined) });

    test.each([
        [undefined, 'justin'],
        ['justin', 'justin'],
        ['bourne', 'bourne'],
    ])('header %p gives %p', (header, actor) => {
        expect(actorOf(req(header))).toBe(actor);
    });
    test.each(['Justin', 'BOURNE', 'admin', '', ' bourne'])('throws a 400 for %p', (header) => {
        let error;
        try {
            actorOf(req(header));
        } catch (e) {
            error = e;
        }
        expect(error).toMatchObject({ name: 'HttpError', status: 400 });
    });
});

describe('newestFrontier', () => {
    const today = '2026-11-29';

    test('returns the id of the latest-dated Frontier sequence', () => {
        const rows = [
            { id: 1, title: 'Frontier Nov 20' },
            { id: 2, title: 'Frontier Nov 28' },
            { id: 3, title: 'Frontier Nov 22' },
        ];
        expect(newestFrontier(rows, today)).toBe(2);
    });
    test('matches the prefix case-insensitively', () => {
        expect(newestFrontier([{ id: 4, title: 'frontier Nov 1' }], today)).toBe(4);
    });
    test('ties go to the higher id', () => {
        const rows = [
            { id: 9, title: 'Frontier Nov 28' },
            { id: 5, title: 'Frontier Nov 28' },
            { id: 7, title: 'Frontier Nov 28' },
        ];
        expect(newestFrontier(rows, today)).toBe(9);
    });
    test('ignores other titles and Frontier titles without a date', () => {
        const rows = [
            { id: 1, title: 'Mon Nov 23' },
            { id: 2, title: 'Frontier' },
            { id: 3, title: 'Frontiers Nov 28' },
            { id: 4, title: 'My Frontier Nov 28' },
        ];
        expect(newestFrontier(rows, today)).toBeNull();
    });
    test('returns null for no rows', () => {
        expect(newestFrontier([], today)).toBeNull();
    });
    test('reads January across the year boundary', () => {
        const rows = [
            { id: 1, title: 'Frontier Dec 30' },
            { id: 2, title: 'Frontier Jan 2' },
        ];
        expect(newestFrontier(rows, '2026-12-31')).toBe(2);
    });
});

describe('serializers', () => {
    test('toBlocker', () => {
        expect(
            toBlocker({
                id: 3,
                project_id: 1,
                title: 'T',
                detail: null,
                created_at: '2026-11-29T01:02:03.004Z',
                created_by: 'bourne',
                updated_at: '2026-11-29T02:00:00.000Z',
                cleared_at: null,
                cleared_by: null,
            })
        ).toEqual({
            id: 3,
            title: 'T',
            detail: null,
            createdAt: '2026-11-29T01:02:03.004Z',
            createdBy: 'bourne',
            updatedAt: '2026-11-29T02:00:00.000Z',
        });
    });
    test('toBlocker turns undefined detail into null', () => {
        expect(toBlocker({ id: 1, title: 'T', created_at: 'a', created_by: 'justin', updated_at: 'b' }).detail).toBeNull();
    });
    test('toNote', () => {
        expect(
            toNote({
                id: 5,
                project_id: 1,
                text: 'body',
                created_at: '2026-11-29T01:00:00.000Z',
                updated_at: '2026-11-29T03:00:00.000Z',
                updated_by: 'justin',
            })
        ).toEqual({
            id: 5,
            text: 'body',
            createdAt: '2026-11-29T01:00:00.000Z',
            updatedAt: '2026-11-29T03:00:00.000Z',
            updatedBy: 'justin',
        });
    });
    test('toChange', () => {
        expect(
            toChange({
                id: 8,
                project_id: 1,
                kind: 'posted',
                text: 'shipped',
                actor: 'justin',
                source: 'api',
                created_at: '2026-11-29T04:00:00.000Z',
            })
        ).toEqual({
            id: 8,
            kind: 'posted',
            text: 'shipped',
            actor: 'justin',
            source: 'api',
            createdAt: '2026-11-29T04:00:00.000Z',
        });
    });
});
