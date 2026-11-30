process.env.TZ = 'America/Los_Angeles';

const {
    closeLabel,
    countdown,
    WEIGHT_TAGS,
    cardWaited,
    laterTimes,
    trayLineText,
    autoSendLabel,
    sentLabel,
} = require('./waitingLabels');

const LA = 'America/Los_Angeles';

describe('closeLabel', () => {
    // 2026-11-10 21:00 PST = 2026-11-11T05:00Z
    const closesAt = '2026-11-11T05:00:00Z';

    test.each([
        ['same day', '2026-11-10T18:00:00Z', 'Closes 9:00 PM today'],
        ['day before', '2026-11-09T20:00:00Z', 'Closes 9:00 PM tomorrow'],
        ['later in the week', '2026-11-07T20:00:00Z', 'Closes 9:00 PM Tue'],
    ])('%s', (_name, now, expected) => {
        expect(closeLabel(closesAt, new Date(now), LA)).toBe(expected);
    });

    test('uses the given time zone for the day, not UTC', () => {
        // 05:00Z on the 11th is still the 10th in Los Angeles
        expect(closeLabel(closesAt, new Date('2026-11-11T01:00:00Z'), LA)).toBe(
            'Closes 9:00 PM today'
        );
    });

    test('tomorrow is right across the November DST change', () => {
        // Oct 31 evening PDT; close Nov 1 21:00 PST = 2026-11-02T05:00Z
        expect(
            closeLabel('2026-11-02T05:00:00Z', new Date('2026-10-31T19:00:00Z'), LA)
        ).toBe('Closes 9:00 PM tomorrow');
    });
});

describe('countdown', () => {
    const now = new Date('2026-11-10T12:00:00Z');

    test.each([
        ['3h 10m', '2026-11-10T15:10:00Z'],
        ['45m', '2026-11-10T12:45:00Z'],
        ['Closing now', '2026-11-10T12:00:00Z'],
        ['Closing now', '2026-11-10T11:00:00Z'],
    ])('gives %s', (expected, closesAt) => {
        expect(countdown(closesAt, now)).toBe(expected);
    });
});

describe('WEIGHT_TAGS', () => {
    test('maps weights to plain words', () => {
        expect(WEIGHT_TAGS).toEqual({
            urgent: 'Urgent',
            week: 'This week',
            whenever: 'Whenever',
        });
    });
});

describe('cardWaited', () => {
    test('says today and counts days', () => {
        const now = new Date(2026, 10, 10, 15, 0);
        expect(cardWaited(new Date(2026, 10, 10, 8, 0).toISOString(), now)).toBe('today');
        expect(cardWaited(new Date(2026, 10, 7, 8, 0).toISOString(), now)).toBe('3 days');
    });
});

describe('laterTimes', () => {
    test('tomorrow 9:00 and next Monday 9:00 on a weekday', () => {
        // Tue 2026-11-10 12:00 PST
        expect(laterTimes(new Date('2026-11-10T20:00:00Z'))).toEqual({
            tomorrow: '2026-11-11T17:00:00.000Z',
            nextWeek: '2026-11-16T17:00:00.000Z',
        });
    });

    test('Monday and Sunday give the coming Monday, never today', () => {
        // Mon 2026-11-09 12:00 PST
        expect(laterTimes(new Date('2026-11-09T20:00:00Z')).nextWeek).toBe(
            '2026-11-16T17:00:00.000Z'
        );
        // Sun 2026-11-08 12:00 PST
        expect(laterTimes(new Date('2026-11-08T20:00:00Z')).nextWeek).toBe(
            '2026-11-09T17:00:00.000Z'
        );
    });

    test('keeps 9:00 local across the November DST change', () => {
        // Fri 2026-10-30 12:00 PDT; Monday Nov 2 is PST so 9:00 = 17:00Z
        expect(laterTimes(new Date('2026-10-30T19:00:00Z'))).toEqual({
            tomorrow: '2026-10-31T16:00:00.000Z',
            nextWeek: '2026-11-02T17:00:00.000Z',
        });
        // Sat 2026-10-31 12:00 PDT; tomorrow Sun Nov 1 is PST
        expect(laterTimes(new Date('2026-10-31T19:00:00Z')).tomorrow).toBe(
            '2026-11-01T17:00:00.000Z'
        );
    });
});

describe('trayLineText', () => {
    test.each([
        [{ kind: 'done', title: 'Pick a venue', replyText: null }, 'Done: Pick a venue'],
        [{ kind: 'reply', title: 'Pick a venue', replyText: 'Yes please' }, 'Reply on Pick a venue: Yes please'],
    ])('%j', (line, expected) => {
        expect(trayLineText(line)).toBe(expected);
    });
});

describe('autoSendLabel', () => {
    const now = new Date('2026-11-10T20:00:00Z');

    test.each([
        ['24 minutes ahead', '2026-11-10T20:24:00Z', 'sends on its own in 24 min'],
        ['rounds partial minutes up', '2026-11-10T20:23:01Z', 'sends on its own in 24 min'],
        ['at the time', '2026-11-10T20:00:00Z', 'sends on its own now'],
        ['past the time', '2026-11-10T19:00:00Z', 'sends on its own now'],
    ])('%s', (_label, autoSendAt, expected) => {
        expect(autoSendLabel(autoSendAt, now)).toBe(expected);
    });
});

describe('sentLabel', () => {
    test('says Bourne got it once received', () => {
        const batch = { sentAt: '2026-11-11T05:14:00Z', receivedAt: '2026-11-11T05:20:00Z' };

        expect(sentLabel(batch, LA)).toBe('Bourne got it');
    });

    test('gives the sent time in the zone while not received', () => {
        const batch = { sentAt: '2026-11-11T05:14:00Z', receivedAt: null };

        expect(sentLabel(batch, LA)).toBe('Sent 9:14 PM');
    });
});
