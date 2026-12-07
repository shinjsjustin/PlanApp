import { groupByDue, lanesByDue, firstLane, newestCards, waitingCardsShown } from './reminderGroups';

const r = (id, dueDate, overdue = false) => ({ id, dueDate, overdue });
const TODAY = '2026-05-10';

describe('groupByDue', () => {
    test('orders groups Overdue, Today, Upcoming, No date and keeps input order inside each', () => {
        const input = [
            r(1, null), r(2, '2026-05-12'), r(3, '2026-05-10'), r(4, '2026-05-01'),
            r(5, '2026-05-11'), r(6, '2026-05-10'), r(7, '2026-04-30'),
        ];
        const groups = groupByDue(input, TODAY);
        expect(groups.map((g) => g.label)).toEqual(['Overdue', 'Today', 'Upcoming', 'No date']);
        expect(groups.map((g) => g.reminders.map((x) => x.id))).toEqual([[4, 7], [3, 6], [2, 5], [1]]);
    });

    test('treats the overdue flag as overdue even when dueDate is today or later', () => {
        const groups = groupByDue([r(1, '2026-05-10', true), r(2, '2026-06-01', true)], TODAY);
        expect(groups).toEqual([{ label: 'Overdue', reminders: [r(1, '2026-05-10', true), r(2, '2026-06-01', true)] }]);
    });

    test('drops empty groups and returns an empty list for no reminders', () => {
        expect(groupByDue([r(1, '2026-05-11')], TODAY).map((g) => g.label)).toEqual(['Upcoming']);
        expect(groupByDue([], TODAY)).toEqual([]);
    });
});

describe('lanesByDue', () => {
    test('always returns the four lanes with counts, empty ones included, input order kept', () => {
        const input = [r(1, null), r(2, '2026-05-12'), r(3, '2026-05-10'), r(4, '2026-05-01'), r(5, '2026-06-01', true)];
        const lanes = lanesByDue(input, TODAY);
        expect(lanes.map((l) => [l.label, l.count])).toEqual([['Overdue', 2], ['Today', 1], ['Upcoming', 1], ['No date', 1]]);
        expect(lanes[0].reminders.map((x) => x.id)).toEqual([4, 5]);
    });

    test('returns four empty lanes for no reminders', () => {
        expect(lanesByDue([], TODAY)).toEqual([
            { label: 'Overdue', count: 0, reminders: [] },
            { label: 'Today', count: 0, reminders: [] },
            { label: 'Upcoming', count: 0, reminders: [] },
            { label: 'No date', count: 0, reminders: [] },
        ]);
    });
});

describe('firstLane', () => {
    test('is Overdue when it has reminders, else Today', () => {
        expect(firstLane(lanesByDue([r(1, '2026-05-01'), r(2, '2026-05-10')], TODAY))).toBe('Overdue');
        expect(firstLane(lanesByDue([r(2, '2026-05-10')], TODAY))).toBe('Today');
        expect(firstLane(lanesByDue([], TODAY))).toBe('Today');
    });
});

describe('newestCards', () => {
    const c = (id, createdAt) => ({ id, createdAt });

    test('returns the n latest by createdAt, newest first, without mutating input', () => {
        const input = [c(1, '2026-05-01T10:00:00Z'), c(2, '2026-05-03T10:00:00Z'), c(3, '2026-05-02T10:00:00Z')];
        const snapshot = [...input];
        expect(newestCards(input, 2).map((x) => x.id)).toEqual([2, 3]);
        expect(input).toEqual(snapshot);
    });

    test('returns all cards when n exceeds the count', () => {
        expect(newestCards([c(1, '2026-05-01'), c(2, '2026-05-02')], 5).map((x) => x.id)).toEqual([2, 1]);
    });
});

describe('waitingCardsShown', () => {
    // 36 cards; id n is created on day n, so a higher id is newer.
    const cards = Array.from({ length: 36 }, (_, i) => ({
        id: i + 1,
        createdAt: `2026-05-${String(i + 1).padStart(2, '0')}`,
    }));

    test('desktop shows the first 8 in input order and counts the rest hidden', () => {
        const { shown, hiddenCount } = waitingCardsShown(cards, false, false);
        expect(shown.map((x) => x.id)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
        expect(hiddenCount).toBe(28);
    });

    test('phone shows the 3 newest, newest first, and counts the rest hidden', () => {
        const { shown, hiddenCount } = waitingCardsShown(cards, true, false);
        expect(shown.map((x) => x.id)).toEqual([36, 35, 34]);
        expect(hiddenCount).toBe(33);
    });

    test('expanded shows every card in input order on desktop and phone', () => {
        [false, true].forEach((isNarrow) => {
            const { shown, hiddenCount } = waitingCardsShown(cards, isNarrow, true);
            expect(shown.map((x) => x.id)).toEqual(cards.map((x) => x.id));
            expect(hiddenCount).toBe(0);
        });
    });

    test('lists under the cap show everything with nothing hidden', () => {
        const few = cards.slice(0, 3);
        expect(waitingCardsShown(few, false, false)).toEqual({ shown: few, hiddenCount: 0 });
        expect(waitingCardsShown(few, true, false).hiddenCount).toBe(0);
        expect(waitingCardsShown([], false, false)).toEqual({ shown: [], hiddenCount: 0 });
    });

    test('exactly 8 cards on desktop hides nothing', () => {
        expect(waitingCardsShown(cards.slice(0, 8), false, false).hiddenCount).toBe(0);
    });
});
