'use strict';

const { brightnessOf, areaStatuses, daysBetween } = require('../../src/lib/bodyStatus');

const TODAY = '2026-10-31';
const card = (main, secondary, lastDoneOn) => ({ main, secondary, lastDoneOn });
const statusOf = (cards, area) => areaStatuses(cards, TODAY).find((s) => s.area === area);

describe('daysBetween', () => {
    test.each([
        ['2026-10-31', '2026-10-31', 0],
        ['2026-10-28', '2026-11-02', 5],
        ['2026-12-31', '2027-01-01', 1],
        ['2026-03-07', '2026-03-09', 2],
    ])('counts whole days from %s to %s', (from, to, days) => {
        expect(daysBetween(from, to)).toBe(days);
    });
});

describe('brightnessOf', () => {
    test.each([
        [0, 1], [1, 1], [2, 1], [6, 0.5], [10, 0], [11, 0], [400, 0],
    ])('main work %i days ago has level %f', (days, level) => {
        expect(brightnessOf(days, 'main')).toBe(level);
    });

    test.each([
        [0, 0.5], [2, 0.5], [6, 0.25], [10, 0], [30, 0],
    ])('secondary work %i days ago is half of main: %f', (days, level) => {
        expect(brightnessOf(days, 'secondary')).toBe(level);
    });

    test.each(['main', 'secondary'])('never worked is 0 for %s', (role) => {
        expect(brightnessOf(null, role)).toBe(0);
    });
});

describe('areaStatuses', () => {
    test('lists all 17 areas in order with their names, all grey when there are no cards', () => {
        const result = areaStatuses([], TODAY);
        expect(result.map((s) => [s.area, s.name])).toEqual([
            ['trapezius', 'Trapezius'],
            ['upper-back', 'Upper back'],
            ['lower-back', 'Lower back'],
            ['chest', 'Chest'],
            ['biceps', 'Biceps'],
            ['triceps', 'Triceps'],
            ['forearms', 'Forearms'],
            ['back-shoulders', 'Back shoulders'],
            ['front-shoulders', 'Front shoulders'],
            ['abs', 'Abs'],
            ['obliques', 'Obliques'],
            ['adductors', 'Adductors'],
            ['abductors', 'Abductors'],
            ['hamstrings', 'Hamstrings'],
            ['quads', 'Quads'],
            ['calves', 'Calves'],
            ['glutes', 'Glutes'],
        ]);
        result.forEach((s) => {
            expect(s).toMatchObject({ level: 0, daysSince: null, lastDoneOn: null });
        });
    });

    test('gives main areas the main level and secondary areas half of it', () => {
        const cards = [card(['chest'], ['abs'], '2026-10-30')];
        expect(statusOf(cards, 'chest')).toEqual({
            area: 'chest', name: 'Chest', level: 1, daysSince: 1, lastDoneOn: '2026-10-30',
        });
        expect(statusOf(cards, 'abs')).toEqual({
            area: 'abs', name: 'Abs', level: 0.5, daysSince: 1, lastDoneOn: '2026-10-30',
        });
    });

    test('takes the brightest card even when it is not the latest', () => {
        const cards = [
            card(['abs'], [], '2026-10-27'),
            card([], ['abs'], '2026-10-31'),
        ];
        expect(statusOf(cards, 'abs').level).toBe(0.75);
    });

    test.each([
        ['main', card(['abs'], [], '2026-10-30'), card([], ['abs'], '2026-10-20')],
        ['secondary', card([], ['abs'], '2026-10-30'), card(['abs'], [], '2026-10-20')],
    ])('daysSince follows the latest entry when it is %s, in either card order', (_, latest, older) => {
        [[latest, older], [older, latest]].forEach((cards) => {
            expect(statusOf(cards, 'abs')).toMatchObject({ daysSince: 1, lastDoneOn: '2026-10-30' });
        });
    });

    test('counts an entry dated after today as 0 days ago, at full level, keeping its date', () => {
        expect(statusOf([card(['abs'], [], '2026-11-01')], 'abs')).toMatchObject({
            level: 1, daysSince: 0, lastDoneOn: '2026-11-01',
        });
    });

    test('reports an entry dated after today over one dated today, in either card order', () => {
        const ahead = card(['abs'], [], '2026-11-01');
        const current = card(['abs'], [], TODAY);
        [[ahead, current], [current, ahead]].forEach((cards) => {
            expect(statusOf(cards, 'abs')).toMatchObject({ daysSince: 0, lastDoneOn: '2026-11-01' });
        });
    });

    test('leaves areas of a never-logged card grey with null daysSince', () => {
        const cards = [card(['chest'], ['abs'], null)];
        ['chest', 'abs'].forEach((area) => {
            expect(statusOf(cards, area)).toMatchObject({
                level: 0, daysSince: null, lastDoneOn: null,
            });
        });
    });
});
