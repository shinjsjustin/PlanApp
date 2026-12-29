'use strict';

const area = (key, name) => Object.freeze({ area: key, name });

const AREAS = Object.freeze([
    area('trapezius', 'Trapezius'),
    area('upper-back', 'Upper back'),
    area('lower-back', 'Lower back'),
    area('chest', 'Chest'),
    area('biceps', 'Biceps'),
    area('triceps', 'Triceps'),
    area('forearms', 'Forearms'),
    area('back-shoulders', 'Back shoulders'),
    area('front-shoulders', 'Front shoulders'),
    area('abs', 'Abs'),
    area('obliques', 'Obliques'),
    area('adductors', 'Adductors'),
    area('abductors', 'Abductors'),
    area('hamstrings', 'Hamstrings'),
    area('quads', 'Quads'),
    area('calves', 'Calves'),
    area('glutes', 'Glutes'),
]);

const MEASURES = Object.freeze(['reps', 'feet', 'steps', 'seconds']);

module.exports = { AREAS, MEASURES };
