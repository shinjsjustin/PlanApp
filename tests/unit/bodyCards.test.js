'use strict';

const { createSchema, patchSchema, toCard, toBodyEntry } = require('../../src/lib/bodyCards');

const valid = { name: 'Row', measure: 'reps', main: ['biceps'], secondary: ['forearms'] };

describe('createSchema', () => {
    test('accepts a card, trimming the name and allowing no secondary muscles', () => {
        expect(createSchema.parse({ ...valid, name: '  Row ', secondary: [] })).toEqual({
            ...valid,
            secondary: [],
        });
    });

    test.each([
        ['a blank name', { name: '   ' }],
        ['a name over 100 characters', { name: 'a'.repeat(101) }],
        ['a bad measure', { measure: 'miles' }],
        ['no main muscle', { main: [] }],
        ['an unknown main area', { main: ['neck'] }],
        ['an unknown secondary area', { secondary: ['neck'] }],
        ['an area twice in main', { main: ['biceps', 'biceps'] }],
        ['an area twice in secondary', { secondary: ['abs', 'abs'] }],
        ['an area in both lists', { secondary: ['biceps'] }],
        ['a missing secondary list', { secondary: undefined }],
        ['an unknown field', { starterKey: 'row' }],
    ])('rejects %s', (_label, change) => {
        expect(createSchema.safeParse({ ...valid, ...change }).success).toBe(false);
    });
});

describe('patchSchema', () => {
    test.each([
        [{ name: 'Curl' }],
        [{ measure: 'seconds' }],
        [{ main: ['abs'], secondary: [] }],
    ])('accepts %j alone', (patch) => {
        expect(patchSchema.parse(patch)).toEqual(patch);
    });

    test.each([
        ['an empty body', {}],
        ['main without secondary', { main: ['abs'] }],
        ['secondary without main', { secondary: ['abs'] }],
        ['an empty main list', { main: [], secondary: ['abs'] }],
        ['an area in both lists', { main: ['abs'], secondary: ['abs'] }],
        ['an unknown field', { name: 'Curl', archivedAt: null }],
    ])('rejects %s', (_label, patch) => {
        expect(patchSchema.safeParse(patch).success).toBe(false);
    });
});

describe('toCard', () => {
    const row = {
        id: 7,
        owner_id: 1,
        starter_key: 'row',
        name: 'Row',
        measure: 'reps',
        main: ['biceps'],
        secondary: [],
        archived_at: null,
        last_done_on: null,
        last_entry: null,
    };

    test('maps a never-done card', () => {
        expect(toCard(row, '2026-10-31')).toEqual({
            id: 7,
            name: 'Row',
            measure: 'reps',
            main: ['biceps'],
            secondary: [],
            archivedAt: null,
            daysSince: null,
            last: null,
        });
    });

    test('counts days from the latest entry of any measure and shows the last one in the current measure', () => {
        const card = toCard(
            {
                ...row,
                archived_at: new Date('2026-10-30T12:00:00Z'),
                last_done_on: '2026-10-29',
                last_entry: { id: 3, sets: 3, amount: 10, pounds: 25.5, done_on: '2026-10-20', actor: 'justin' },
            },
            '2026-10-31'
        );

        expect(card.archivedAt).toBe('2026-10-30T12:00:00.000Z');
        expect(card.daysSince).toBe(2);
        expect(card.last).toEqual({ sets: 3, amount: 10, pounds: 25.5, doneOn: '2026-10-20' });
    });

    test('counts a card last done after today as 0 days ago', () => {
        expect(toCard({ ...row, last_done_on: '2026-11-01' }, '2026-10-31').daysSince).toBe(0);
    });
});

describe('toBodyEntry', () => {
    const row = {
        id: 3, card_id: 7, done_on: '2026-10-20', sets: 3, amount: 10, measure: 'reps', pounds: null,
        actor: 'bourne', created_at: new Date('2026-10-20T12:00:00Z'),
    };
    const entry = {
        id: 3, cardId: 7, cardName: 'Row', doneOn: '2026-10-20', sets: 3, amount: 10, measure: 'reps',
        pounds: null, actor: 'bourne',
    };

    test('takes the card name from a joined row or from the caller', () => {
        expect(toBodyEntry({ ...row, card_name: 'Row' })).toEqual(entry);
        expect(toBodyEntry(row, 'Row')).toEqual(entry);
    });
});
