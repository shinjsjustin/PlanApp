'use strict';

const { closesAtFor, DEFAULT_TIME_ZONE, CLOSE_TIME } = require('../../src/lib/gateClose');

const LA = 'America/Los_Angeles';
const closes = (opened, hours) => closesAtFor(new Date(opened), LA, hours).toISOString();

describe('gateClose', () => {
    it('defaults to Los Angeles at 21:00', () => {
        expect(DEFAULT_TIME_ZONE).toBe('America/Los_Angeles');
        expect(CLOSE_TIME).toBe('21:00:00');
    });

    it.each([
        ['Mon 10:00 closes that Monday 21:00', '2026-01-05T18:00:00Z', 0, '2026-01-06T05:00:00Z'],
        ['Sun 09:00 closes Mon 21:00', '2026-01-04T17:00:00Z', 0, '2026-01-06T05:00:00Z'],
        ['Sat 22:00 with 0 hours closes Mon 21:00', '2026-01-04T06:00:00Z', 0, '2026-01-06T05:00:00Z'],
        ['Mon 18:00 with 5 hours closes Tue 21:00', '2026-01-06T02:00:00Z', 5, '2026-01-07T05:00:00Z'],
        ['Tue 10:00 with 168 hours closes next Tue 21:00', '2026-01-06T18:00:00Z', 168, '2026-01-14T05:00:00Z'],
        ['a pushed day landing on Sunday moves to Monday', '2026-01-10T18:00:00Z', 12, '2026-01-13T05:00:00Z'],
        ['opened exactly at 21:00 with 0 hours goes to next day', '2026-01-06T05:00:00Z', 0, '2026-01-07T05:00:00Z'],
        ['spring DST: Sat 22:00 PST closes Mon 21:00 PDT', '2026-03-08T06:00:00Z', 0, '2026-03-10T04:00:00Z'],
        ['fall DST: Sat 22:00 PDT closes Mon 21:00 PST', '2026-11-01T05:00:00Z', 0, '2026-11-03T05:00:00Z'],
    ])('%s', (_name, opened, hours, expected) => {
        expect(closes(opened, hours)).toBe(new Date(expected).toISOString());
    });
});
