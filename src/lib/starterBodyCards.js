'use strict';

const card = (key, name, measure, main, secondary) =>
    Object.freeze({
        key,
        name,
        measure,
        main: Object.freeze(main),
        secondary: Object.freeze(secondary),
    });

module.exports = Object.freeze([
    card('farmer-walk', 'Farmer walk', 'feet',
        ['forearms', 'abs', 'obliques', 'lower-back'],
        ['trapezius', 'glutes', 'front-shoulders', 'quads', 'hamstrings']),
    card('push-up', 'Push-up', 'reps', ['chest', 'triceps'], ['front-shoulders', 'abs']),
    card('row', 'Row', 'reps',
        ['upper-back', 'biceps'],
        ['trapezius', 'back-shoulders', 'forearms', 'lower-back']),
    card('squat', 'Squat', 'reps',
        ['quads', 'glutes'],
        ['hamstrings', 'lower-back', 'abs', 'calves']),
    card('overhead-press', 'Overhead press', 'reps',
        ['front-shoulders', 'triceps'],
        ['trapezius', 'abs']),
    card('calf-raise', 'Calf raise', 'reps', ['calves'], []),
]);
