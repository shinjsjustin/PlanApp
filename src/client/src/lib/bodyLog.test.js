import { draftFor, toPayload, validate } from './bodyLog';

const draft = (extra) => ({ sets: '3', amount: '10', pounds: '25', ...extra });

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
    test.each(['', '0', '9999.99', '12.5', '.25'])('accepts pounds %p', (pounds) => {
        expect(validate(draft({ pounds }))).toEqual({});
    });

    test.each(['0', '1.5', '', '-1', 'ten'])('rejects sets %p', (sets) => {
        expect(validate(draft({ sets }))).toEqual({ sets: 'Enter a whole number from 1.' });
    });

    test.each(['0', '2.5', ''])('rejects amount %p', (amount) => {
        expect(validate(draft({ amount }))).toEqual({ amount: 'Enter a whole number from 1.' });
    });

    test('rejects a count over the API limit', () => {
        expect(validate(draft({ sets: '4294967295' }))).toEqual({});
        expect(validate(draft({ sets: '4294967296' }))).toEqual({ sets: 'Enter a whole number from 1.' });
    });

    test.each(['-0.01','10000', '9999.999', '1.234', 'abc', '.'])('rejects pounds %p', (pounds) => {
        expect(validate(draft({ pounds }))).toEqual({ pounds: 'Enter pounds from 0 to 9999.99, or leave blank.' });
    });
});
