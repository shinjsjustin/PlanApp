'use strict';

const { ZodError } = require('zod');

const {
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
} = require('../../src/lib/waiting');

const rejects = (schema, value) => expect(() => schema.parse(value)).toThrow(ZodError);

describe('cardPutSchema', () => {
    const good = { title: ' Call bank ', body: 'b', area: 'money', link: 'https://x.test/a', weight: 'week' };

    test('accepts a full card and trims the title', () => {
        expect(cardPutSchema.parse(good)).toEqual({ ...good, title: 'Call bank' });
    });
    test('accepts null body, area and link', () => {
        expect(cardPutSchema.parse({ ...good, body: null, area: null, link: null })).toMatchObject({
            body: null,
            area: null,
            link: null,
        });
    });
    test('accepts the limits', () => {
        cardPutSchema.parse({
            ...good,
            title: 'x'.repeat(150),
            body: 'x'.repeat(2000),
            area: 'x'.repeat(60),
            link: `https://x.test/${'a'.repeat(484)}`,
        });
    });
    test.each([
        ['blank title', { title: '   ' }],
        ['long title', { title: 'x'.repeat(151) }],
        ['long body', { body: 'x'.repeat(2001) }],
        ['long area', { area: 'x'.repeat(61) }],
        ['long link', { link: `https://x.test/${'a'.repeat(486)}` }],
        ['ftp link', { link: 'ftp://x.test' }],
        ['javascript link', { link: 'javascript:alert(1)' }],
        ['bad weight', { weight: 'soon' }],
        ['missing weight', { weight: undefined }],
        ['unknown key', { extra: 1 }],
    ])('rejects %s', (_name, patch) => {
        rejects(cardPutSchema, { ...good, ...patch });
    });
});

describe('gatePutSchema', () => {
    const good = { title: 'Plan', area: null, kind: 'plan', ahead: 'a', ifNothing: 'n' };

    test('defaults minWindowHours to 0 and leaves closesAt out', () => {
        expect(gatePutSchema.parse(good)).toEqual({ ...good, minWindowHours: 0 });
    });
    test('accepts closesAt and the limits', () => {
        const gate = {
            ...good,
            area: 'x'.repeat(60),
            ahead: 'x'.repeat(1000),
            ifNothing: 'x'.repeat(1000),
            minWindowHours: 168,
            closesAt: '2026-12-01T10:00:00.000Z',
        };
        expect(gatePutSchema.parse(gate)).toEqual(gate);
    });
    test.each(['game_plan', 'plan', 'problem_phase', 'content'])('accepts kind %s', (kind) => {
        gatePutSchema.parse({ ...good, kind });
    });
    test.each([
        ['blank title', { title: ' ' }],
        ['long title', { title: 'x'.repeat(151) }],
        ['long area', { area: 'x'.repeat(61) }],
        ['bad kind', { kind: 'other' }],
        ['empty ahead', { ahead: '' }],
        ['long ahead', { ahead: 'x'.repeat(1001) }],
        ['empty ifNothing', { ifNothing: '' }],
        ['long ifNothing', { ifNothing: 'x'.repeat(1001) }],
        ['negative window', { minWindowHours: -1 }],
        ['window too big', { minWindowHours: 169 }],
        ['fractional window', { minWindowHours: 1.5 }],
        ['closesAt not an instant', { closesAt: 'tomorrow' }],
        ['unknown key', { extra: 1 }],
    ])('rejects %s', (_name, patch) => {
        rejects(gatePutSchema, { ...good, ...patch });
    });
});

describe('gatePatchSchema', () => {
    test('accepts any one field', () => {
        gatePatchSchema.parse({ title: 'T' });
        gatePatchSchema.parse({ ahead: 'a' });
        gatePatchSchema.parse({ ifNothing: 'n' });
        gatePatchSchema.parse({ closesAt: '2026-12-01T10:00:00Z' });
    });
    test.each([
        ['empty patch', {}],
        ['blank title', { title: ' ' }],
        ['long ahead', { ahead: 'x'.repeat(1001) }],
        ['bad closesAt', { closesAt: 'soon' }],
        ['unknown key', { title: 'T', kind: 'plan' }],
    ])('rejects %s', (_name, value) => {
        rejects(gatePatchSchema, value);
    });
});

describe('pressSchema', () => {
    test('accepts green and hold without a reason', () => {
        expect(pressSchema.parse({ choice: 'green' })).toEqual({ choice: 'green' });
        pressSchema.parse({ choice: 'hold', reason: 'later' });
    });
    test('accepts reject with a reason', () => {
        expect(pressSchema.parse({ choice: 'reject', reason: ' no ' })).toEqual({ choice: 'reject', reason: 'no' });
    });
    test.each([
        ['reject without reason', { choice: 'reject' }],
        ['reject with blank reason', { choice: 'reject', reason: '  ' }],
        ['long reason', { choice: 'hold', reason: 'x'.repeat(501) }],
        ['empty reason', { choice: 'green', reason: '' }],
        ['bad choice', { choice: 'maybe' }],
        ['unknown key', { choice: 'green', extra: 1 }],
    ])('rejects %s', (_name, value) => {
        rejects(pressSchema, value);
    });
});

describe('replySchema', () => {
    test('trims the text', () => {
        expect(replySchema.parse({ text: ' hi ' })).toEqual({ text: 'hi' });
    });
    test.each([{ text: '  ' }, { text: 'x'.repeat(2001) }, {}, { text: 'a', extra: 1 }])('rejects %p', (v) => {
        rejects(replySchema, v);
    });
});

describe('laterSchema', () => {
    test('accepts an instant', () => {
        laterSchema.parse({ until: '2026-12-01T10:00:00.000Z' });
    });
    test.each([{}, { until: 'next week' }, { until: '2026-12-01' }, { until: '2026-12-01T10:00:00Z', x: 1 }])(
        'rejects %p',
        (v) => rejects(laterSchema, v)
    );
});

describe('settingsSchema', () => {
    test('accepts an IANA zone', () => {
        settingsSchema.parse({ timeZone: 'America/Chicago' });
    });
    test.each([{}, { timeZone: 'Mars/Base' }, { timeZone: 5 }, { timeZone: 'UTC', x: 1 }])('rejects %p', (v) => {
        rejects(settingsSchema, v);
    });
});

describe('sinceSchema', () => {
    test('defaults to 0 and reads digit strings', () => {
        expect(sinceSchema.parse({})).toEqual({ since: 0 });
        expect(sinceSchema.parse({ since: '42' })).toEqual({ since: 42 });
        expect(sinceSchema.parse({ since: '0' })).toEqual({ since: 0 });
    });
    test.each([{ since: '-1' }, { since: '1.5' }, { since: 'abc' }, { since: '' }, { since: 3 }, { since: '1', x: 1 }])(
        'rejects %p',
        (v) => rejects(sinceSchema, v)
    );
});

describe('trayLine', () => {
    const card = { id: 'c1', title: 'Call bank' };
    test('done line', () => {
        expect(trayLine('done', card)).toBe('Done: c1 "Call bank"');
    });
    test('reply line', () => {
        expect(trayLine('reply', card, 'on it')).toBe('Reply on c1 "Call bank": on it');
    });
});

describe('sortCards', () => {
    const c = (id, weight, createdAt) => ({ id, weight, createdAt });
    test('urgent, week, whenever, oldest first, without mutating', () => {
        const input = [
            c('w2', 'whenever', '2026-01-02T00:00:00.000Z'),
            c('u2', 'urgent', '2026-01-03T00:00:00.000Z'),
            c('k1', 'week', '2026-01-01T00:00:00.000Z'),
            c('u1', 'urgent', '2026-01-01T00:00:00.000Z'),
            c('w1', 'whenever', '2026-01-01T00:00:00.000Z'),
        ];
        const copy = [...input];
        expect(sortCards(input).map((x) => x.id)).toEqual(['u1', 'u2', 'k1', 'w1', 'w2']);
        expect(input).toEqual(copy);
    });
});

describe('wire shapes', () => {
    test('toCard maps a row', () => {
        expect(
            toCard({
                id: 1,
                external_id: 'c1',
                title: 'T',
                body: null,
                area: 'a',
                link: null,
                weight: 'urgent',
                status: 'open',
                snoozed_until: null,
                created_at: '2026-11-30T01:00:00.000Z',
                updated_at: '2026-11-30T02:00:00.000Z',
                updated_by: 'justin',
                card_owner: 'bourne',
                due_date: null,
                due_time: null,
                time_zone: null,
                place_id: null,
                location_trigger: 'none',
            })
        ).toEqual({
            id: 'c1',
            title: 'T',
            body: null,
            area: 'a',
            link: null,
            weight: 'urgent',
            status: 'open',
            snoozedUntil: null,
            createdAt: '2026-11-30T01:00:00.000Z',
            updatedAt: '2026-11-30T02:00:00.000Z',
            updatedBy: 'justin',
            owner: 'bourne',
            dueDate: null,
            dueTime: null,
            timeZone: null,
            placeId: null,
            trigger: 'none',
            tags: [],
        });
    });

    test('toTrayLine uses the external card id and keeps the title', () => {
        expect(
            toTrayLine({
                id: 7,
                card_external_id: 'c1',
                kind: 'reply',
                title: 'T',
                reply_text: 'hi',
                line: 'Reply on c1 "T": hi',
                created_at: '2026-11-30T03:00:00.000Z',
            })
        ).toEqual({
            id: 7,
            cardId: 'c1',
            kind: 'reply',
            title: 'T',
            replyText: 'hi',
            line: 'Reply on c1 "T": hi',
            createdAt: '2026-11-30T03:00:00.000Z',
        });
        expect(toTrayLine({ id: 8, card_external_id: 'c1', kind: 'done', title: 'T', line: 'x', created_at: 'z' }))
            .toMatchObject({ replyText: null });
    });

    test('toGate maps a row', () => {
        expect(
            toGate({
                id: 3,
                external_id: 'g1',
                title: 'G',
                area: null,
                kind: 'plan',
                ahead: 'a',
                if_nothing: 'n',
                min_window_hours: 24,
                opened_at: '2026-11-30T01:00:00.000Z',
                closes_at: '2026-12-01T01:00:00.000Z',
                status: 'closed',
                outcome: 'rejected',
                reason: 'no',
                outcome_at: '2026-11-30T05:00:00.000Z',
            })
        ).toEqual({
            id: 'g1',
            title: 'G',
            area: null,
            kind: 'plan',
            ahead: 'a',
            ifNothing: 'n',
            minWindowHours: 24,
            openedAt: '2026-11-30T01:00:00.000Z',
            closesAt: '2026-12-01T01:00:00.000Z',
            status: 'closed',
            outcome: 'rejected',
            reason: 'no',
            outcomeAt: '2026-11-30T05:00:00.000Z',
        });
    });

    test('toGate nulls absent outcome fields', () => {
        expect(toGate({ external_id: 'g', title: 't', kind: 'plan', status: 'open' })).toMatchObject({
            area: null,
            outcome: null,
            reason: null,
            outcomeAt: null,
        });
    });

    test('toEvent uses the external gate id', () => {
        expect(
            toEvent({
                id: 5,
                gate_external_id: 'g1',
                kind: 'rejected',
                reason: 'no',
                actor: 'justin',
                created_at: '2026-11-30T05:00:00.000Z',
            })
        ).toEqual({
            id: 5,
            gateId: 'g1',
            kind: 'rejected',
            reason: 'no',
            actor: 'justin',
            createdAt: '2026-11-30T05:00:00.000Z',
        });
        expect(toEvent({ id: 6, gate_external_id: 'g1', kind: 'opened', actor: 'server', created_at: 'z' }).reason).toBeNull();
    });

    test('toBatch maps a row with its lines', () => {
        const row = {
            id: 2,
            text: 'Done: c1 "T"',
            sent_at: '2026-11-30T06:00:00.000Z',
            sent_by: 'auto',
            received_at: null,
        };
        expect(toBatch(row, ['Done: c1 "T"'])).toEqual({
            id: 2,
            text: 'Done: c1 "T"',
            lines: ['Done: c1 "T"'],
            sentAt: '2026-11-30T06:00:00.000Z',
            sentBy: 'auto',
            receivedAt: null,
        });
        expect(toBatch(row).lines).toEqual([]);
    });
});

describe('toCard justin fields', () => {
    const row = {
        external_id: 'j-4',
        title: 'T',
        weight: 'whenever',
        status: 'open',
        created_at: 'a',
        updated_at: 'b',
        updated_by: 'justin',
        card_owner: 'justin',
        due_date: '2026-12-08',
        due_time: '09:30',
        time_zone: 'America/Chicago',
        place_id: 3,
        location_trigger: 'arrive',
    };

    test('returns owner, due date and time, zone, place, trigger and tags', () => {
        expect(toCard(row, [{ id: 1, name: 'Work' }])).toMatchObject({
            owner: 'justin',
            dueDate: '2026-12-08',
            dueTime: '09:30',
            timeZone: 'America/Chicago',
            placeId: 3,
            trigger: 'arrive',
            tags: [{ id: 1, name: 'Work' }],
        });
    });
    test('defaults tags to [] and empty fields to null', () => {
        expect(
            toCard({ ...row, due_date: null, due_time: null, time_zone: null, place_id: null, location_trigger: 'none' })
        ).toMatchObject({ dueDate: null, dueTime: null, timeZone: null, placeId: null, trigger: 'none', tags: [] });
    });
});

describe('justinCardSchema', () => {
    test('accepts a title alone and trims it', () => {
        expect(justinCardSchema.parse({ title: ' Buy milk ' })).toEqual({ title: 'Buy milk' });
    });
    test('accepts every field', () => {
        const full = {
            title: 'x'.repeat(500),
            dueDate: '2026-12-08',
            dueTime: '23:59',
            placeId: 2,
            trigger: 'leave',
            tags: ['a', 'b'.repeat(32)],
        };
        expect(justinCardSchema.parse(full)).toEqual(full);
    });
    test.each([
        ['no title', {}],
        ['blank title', { title: '  ' }],
        ['title over 500', { title: 'x'.repeat(501) }],
        ['bad date', { title: 't', dueDate: '2026-02-30' }],
        ['bad time', { title: 't', dueDate: '2026-12-08', dueTime: '24:00' }],
        ['time without date', { title: 't', dueTime: '09:30' }],
        ['bad trigger', { title: 't', trigger: 'near' }],
        ['bad place', { title: 't', placeId: 0 }],
        ['empty tag', { title: 't', tags: [''] }],
        ['tag over 32', { title: 't', tags: ['x'.repeat(33)] }],
        ['unknown field', { title: 't', weight: 'urgent' }],
    ])('rejects %s', (_name, value) => rejects(justinCardSchema, value));
});

describe('justinCardPatchSchema', () => {
    test('accepts any subset, including none, and clearing with null', () => {
        expect(justinCardPatchSchema.parse({})).toEqual({});
        expect(justinCardPatchSchema.parse({ dueDate: null, dueTime: null, placeId: null })).toEqual({
            dueDate: null,
            dueTime: null,
            placeId: null,
        });
        expect(justinCardPatchSchema.parse({ title: ' n ', tags: [] })).toEqual({ title: 'n', tags: [] });
    });
    test.each([
        ['blank title', { title: '' }],
        ['time while clearing the date', { dueDate: null, dueTime: '09:30' }],
        ['bad trigger', { trigger: 'x' }],
        ['unknown field', { status: 'done' }],
    ])('rejects %s', (_name, value) => rejects(justinCardPatchSchema, value));
    test('accepts dueTime alone, leaving the date check to the stored card', () => {
        expect(justinCardPatchSchema.parse({ dueTime: '09:30' })).toEqual({ dueTime: '09:30' });
    });
});
