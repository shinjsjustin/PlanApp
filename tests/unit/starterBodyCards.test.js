'use strict';

const { AREAS, MEASURES } = require('../../src/lib/bodyAreas');
const starterBodyCards = require('../../src/lib/starterBodyCards');

describe('starterBodyCards', () => {
    test('lists the six cards with their measures and muscles', () => {
        expect(starterBodyCards).toEqual([
            {
                key: 'farmer-walk',
                name: 'Farmer walk',
                measure: 'feet',
                main: ['forearms', 'abs', 'obliques', 'lower-back'],
                secondary: ['trapezius', 'glutes', 'front-shoulders', 'quads', 'hamstrings'],
            },
            {
                key: 'push-up',
                name: 'Push-up',
                measure: 'reps',
                main: ['chest', 'triceps'],
                secondary: ['front-shoulders', 'abs'],
            },
            {
                key: 'row',
                name: 'Row',
                measure: 'reps',
                main: ['upper-back', 'biceps'],
                secondary: ['trapezius', 'back-shoulders', 'forearms', 'lower-back'],
            },
            {
                key: 'squat',
                name: 'Squat',
                measure: 'reps',
                main: ['quads', 'glutes'],
                secondary: ['hamstrings', 'lower-back', 'abs', 'calves'],
            },
            {
                key: 'overhead-press',
                name: 'Overhead press',
                measure: 'reps',
                main: ['front-shoulders', 'triceps'],
                secondary: ['trapezius', 'abs'],
            },
            { key: 'calf-raise', name: 'Calf raise', measure: 'reps', main: ['calves'], secondary: [] },
        ]);
    });

    test('uses only tracked areas and known measures', () => {
        const areas = AREAS.map((a) => a.area);
        expect(MEASURES).toEqual(['reps', 'feet', 'steps', 'seconds']);
        starterBodyCards.forEach((c) => {
            expect(MEASURES).toContain(c.measure);
            [...c.main, ...c.secondary].forEach((area) => expect(areas).toContain(area));
        });
    });

    test('is frozen all the way down, as is the area list', () => {
        [starterBodyCards, AREAS, MEASURES, ...AREAS].forEach((v) => {
            expect(Object.isFrozen(v)).toBe(true);
        });
        starterBodyCards.forEach((c) => {
            [c, c.main, c.secondary].forEach((v) => expect(Object.isFrozen(v)).toBe(true));
        });
    });
});
