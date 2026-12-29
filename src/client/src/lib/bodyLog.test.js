import { AMOUNT_LABELS, draftFor, entryDraft, toPayload, validate } from './bodyLog';

const draft = (extra) => ({ sets: '3', amount: '10', pounds: '25', ...extra });
const context = { measure: 'reps', today: '2026-10-30' };
const check = (extra, options) => validate(draft(extra), { ...context, ...options });
const SETS_ERROR = 'Sets must be a whole number from 1.';
const REPS_ERROR = 'Reps must be a whole number from 1.';
const POUNDS_ERROR = 'Pounds must be from 0 to 9999.99, or blank.';
const DATE_ERROR = 'Date must be today or earlier.';

describe('draftFor', () => {
    test('pre-fills from the last entry', () => {
        const last = { sets: 3, amount: 10, pounds: 22.5, doneOn: '2026-10-29' };

        expect(draftFor({ last })).toEqual({ sets: '3', amount: '10', pounds: '22.5' });
    });

    test('leaves pounds blank when the last entry had none', () => {
        const last = { sets: 2, amount: 30, pounds: null, doneOn: '2026-10-29' };

        expect(draftFor({ last })).toEqual({ sets: '2', amount: '30', pounds: '' });
    });

    test('is blank for a card with no last entry', () => {
        expect(draftFor({ last: null })).toEqual({ sets: '', amount: '', pounds: '' });
    });
});

describe('toPayload', () => {
    test('gives exactly sets, amount and pounds as numbers', () => {
        expect(toPayload(draft({ pounds: '22.5' }))).toStrictEqual({ sets: 3, amount: 10, pounds: 22.5 });
    });

    test('sends blank pounds as null', () => {
        expect(toPayload(draft({ pounds: ' ' }))).toStrictEqual({ sets: 3, amount: 10, pounds: null });
    });
});

describe('validate', () => {
    test.each(['0', '9999.99', '12.5', '.25', ''])('accepts pounds %p', (pounds) => {
        expect(check({ pounds })).toEqual({});
    });

    test.each(['0', '1.5', '', '-1', 'ten'])('rejects sets %p, naming the field', (sets) => {
        expect(check({ sets })).toEqual({ sets: SETS_ERROR });
    });

    test.each(['0', '2.5', ''])('rejects amount %p, naming the measure', (amount) => {
        expect(check({ amount })).toEqual({ amount: REPS_ERROR });
    });

    test.each([
        ['reps', 'Reps'],
        ['feet', 'Feet'],
        ['steps', 'Steps'],
        ['seconds', 'Seconds'],
    ])('calls a %s amount %s', (measure, label) => {
        expect(AMOUNT_LABELS[measure]).toBe(label);
        expect(check({ amount: '' }, { measure })).toEqual({ amount: `${label} must be a whole number from 1.` });
    });

    test('rejects a count over the API limit', () => {
        expect(check({ sets: '4294967295' })).toEqual({});
        expect(check({ sets: '4294967296' })).toEqual({ sets: SETS_ERROR });
    });

    test.each(['-0.01', '10000', '9999.999', '1.234', 'abc', '.'])('rejects pounds %p', (pounds) => {
        expect(check({ pounds })).toEqual({ pounds: POUNDS_ERROR });
    });

    test.each(['2026-10-30', '2026-10-29', '2025-12-31'])('accepts the date %p', (on) => {
        expect(check({ on })).toEqual({});
    });

    test.each(['', '2026-10-31', '2027-01-01', 'yesterday'])('rejects the date %p', (on) => {
        expect(check({ on })).toEqual({ on: DATE_ERROR });
    });
});

describe('dated draft', () => {
    test('payload is exactly sets, amount, pounds and on', () => {
        expect(toPayload(draft({ on: '2026-10-29' })))
            .toStrictEqual({ sets: 3, amount: 10, pounds: 25, on: '2026-10-29' });
    });

    test('keeps an empty on, so it is never silently dropped', () => {
        expect(toPayload(draft({ on: '' }))).toStrictEqual({ sets: 3, amount: 10, pounds: 25, on: '' });
    });
});

describe('entryDraft', () => {
    const entry = {
        id: 90, cardId: 4, cardName: 'Row', doneOn: '2026-10-29',
        sets: 3, amount: 10, measure: 'reps', pounds: 22.5, actor: 'justin',
    };

    test('gives the editable fields as input strings', () => {
        expect(entryDraft(entry)).toStrictEqual({ sets: '3', amount: '10', pounds: '22.5', on: '2026-10-29' });
    });

    test('leaves pounds blank when the entry had none', () => {
        expect(entryDraft({ ...entry, pounds: null }).pounds).toBe('');
    });
});
