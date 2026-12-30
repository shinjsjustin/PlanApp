import {
    MEASURE_OPTIONS, emptyDraft, fromCard, setRole, cycleRole, pickedAreas, validate, toPayload,
} from './bodyCardForm';

describe('drafts', () => {
    test('offers the four measures, labelled, in the documented order', () => {
        expect(MEASURE_OPTIONS.map((option) => option.value)).toEqual(['reps', 'feet', 'steps', 'seconds']);
        expect(MEASURE_OPTIONS.every((option) => option.label.trim())).toBe(true);
    });

    test('a blank draft starts in reps with no muscles', () => {
        expect(emptyDraft()).toEqual({ name: '', measure: 'reps', roles: {} });
    });

    test('fromCard copies name, measure and both muscle lists', () => {
        const card = {
            id: 4, name: 'Row', measure: 'feet', main: ['upper-back', 'lower-back'], secondary: ['biceps'],
            archivedAt: null, daysSince: 2, last: null,
        };

        expect(fromCard(card)).toEqual({
            name: 'Row',
            measure: 'feet',
            roles: { 'upper-back': 'main', 'lower-back': 'main', biceps: 'secondary' },
        });
    });
});

describe('setRole', () => {
    const draft = Object.freeze({ name: 'Row', measure: 'reps', roles: Object.freeze({ chest: 'main' }) });

    test.each([
        ['adds a main muscle', 'abs', 'main', { chest: 'main', abs: 'main' }],
        ['adds a secondary muscle', 'abs', 'secondary', { chest: 'main', abs: 'secondary' }],
        ['moves main to secondary, not both', 'chest', 'secondary', { chest: 'secondary' }],
        ['removes a muscle for an empty role', 'chest', '', {}],
    ])('%s', (_, area, role, roles) => {
        expect(setRole(draft, area, role)).toStrictEqual({ name: 'Row', measure: 'reps', roles });
        expect(draft.roles).toEqual({ chest: 'main' });
    });
});

describe('cycleRole', () => {
    const frozen = (roles) => Object.freeze({ name: 'Row', measure: 'reps', roles: Object.freeze(roles) });

    test.each([
        ['none to main', { abs: 'secondary' }, { abs: 'secondary', chest: 'main' }],
        ['main to secondary', { abs: 'secondary', chest: 'main' }, { abs: 'secondary', chest: 'secondary' }],
        ['secondary to none', { abs: 'secondary', chest: 'secondary' }, { abs: 'secondary' }],
    ])('moves one area from %s', (_, before, after) => {
        const draft = frozen({ ...before });

        expect(cycleRole(draft, 'chest')).toStrictEqual({ name: 'Row', measure: 'reps', roles: after });
        expect(draft.roles).toStrictEqual(before);
    });
});

describe('pickedAreas', () => {
    test.each([
        ['main', { chest: 'main' }, 1],
        ['secondary', { chest: 'secondary' }, 0.4],
        ['none', { abs: 'main' }, 0],
    ])('gives the level for %s, whatever the training level was', (_, roles, level) => {
        [0, 0.7, 1].forEach((trained) => {
            const areas = Object.freeze([Object.freeze({ area: 'chest', name: 'Chest', level: trained, daysSince: 2 })]);

            expect(pickedAreas(areas, roles)).toStrictEqual([{ area: 'chest', name: 'Chest', level, daysSince: 2 }]);
            expect(areas[0].level).toBe(trained);
        });
    });
});

describe('validate', () => {
    const good = { name: 'Row', measure: 'reps', roles: { chest: 'main' } };

    test('is empty for a valid draft, up to 100 characters after trimming', () => {
        expect(validate(good)).toEqual({});
        expect(validate({ ...good, name: ` ${'a'.repeat(100)} ` })).toEqual({});
    });

    test.each([
        ['a blank name', { name: '   ' }, 'name', /enter a name/i],
        ['a name over 100 characters', { name: 'a'.repeat(101) }, 'name', /100 characters/],
        ['no muscles', { roles: {} }, 'main', /main muscle/i],
        ['only secondary muscles', { roles: { chest: 'secondary' } }, 'main', /main muscle/i],
    ])('flags %s', (_, change, field, message) => {
        const errors = validate({ ...good, ...change });

        expect(Object.keys(errors)).toEqual([field]);
        expect(errors[field]).toMatch(message);
    });
});

describe('toPayload', () => {
    test('gives exactly the trimmed name, measure and both muscle lists', () => {
        const draft = {
            name: '  Row ', measure: 'steps', roles: { 'upper-back': 'main', biceps: 'secondary', abs: 'main' },
        };

        expect(toPayload(draft)).toStrictEqual({
            name: 'Row', measure: 'steps', main: ['upper-back', 'abs'], secondary: ['biceps'],
        });
    });

    test('gives an empty secondary list when there is none', () => {
        expect(toPayload({ name: 'Press', measure: 'reps', roles: { chest: 'main' } })).toStrictEqual({
            name: 'Press', measure: 'reps', main: ['chest'], secondary: [],
        });
    });
});
