import { trackRange, startKey, trackBar, groupTray } from './trackTimeline';

const item = (trackedAt, dueDate) => ({ id: 'x', trackedAt, dueDate });
const localIso = (y, m, d, h) => new Date(y, m - 1, d, h, 0, 0).toISOString();

describe('trackRange', () => {
    it('starts 4 days before today and spans 21 days with no items', () => {
        expect(trackRange('2026-03-10', [])).toEqual({ start: '2026-03-06', days: 21 });
    });

    it('keeps 21 days when the farthest deadline already fits', () => {
        const range = trackRange('2026-03-10', [item(localIso(2026, 3, 10, 9), '2026-03-26')]);
        expect(range.days).toBe(21);
    });

    it('stretches to cover the farthest deadline day', () => {
        // 2026-03-06 .. 2026-04-15 is 40 days apart, so day index 40 needs 41 days.
        const range = trackRange('2026-03-10', [
            item(localIso(2026, 3, 10, 9), '2026-03-12'),
            item(localIso(2026, 3, 10, 9), '2026-04-15'),
        ]);
        expect(range).toEqual({ start: '2026-03-06', days: 41 });
    });
});

describe('startKey', () => {
    it('is the browser-local day of the instant', () => {
        expect(startKey(localIso(2026, 3, 9, 23))).toBe('2026-03-09');
        expect(startKey(localIso(2026, 3, 10, 0))).toBe('2026-03-10');
    });
});

describe('trackBar', () => {
    const range = { start: '2026-03-06', days: 20 };

    it('runs from the tracked day to the end of the due day', () => {
        // tracked day index 4, due day index 7 -> 4 days wide of 20
        const bar = trackBar(item(localIso(2026, 3, 10, 9), '2026-03-13'), range);
        expect(bar).toEqual({ left: 20, width: 20, cutStart: false, cutEnd: false });
    });

    it('cuts at the left edge when tracked before the range', () => {
        const bar = trackBar(item(localIso(2026, 3, 1, 9), '2026-03-07'), range);
        expect(bar).toEqual({ left: 0, width: 10, cutStart: true, cutEnd: false });
    });

    it('cuts at the right edge when due after the range', () => {
        const bar = trackBar(item(localIso(2026, 3, 20, 9), '2026-04-30'), range);
        expect(bar).toEqual({ left: 70, width: 30, cutStart: false, cutEnd: true });
    });

    it('has no tone, late or otherwise', () => {
        const bar = trackBar(item(localIso(2026, 3, 10, 9), '2026-03-08'), range);
        expect(bar).not.toHaveProperty('tone');
        expect(bar).not.toHaveProperty('tail');
    });
});

describe('groupTray', () => {
    const entry = (todoId, projectId, projectTitle, projectColor) => ({
        todoId, text: `t${todoId}`, projectId, projectTitle, projectColor,
    });

    it('groups by project in server order', () => {
        const tray = [
            entry(1, 7, 'Beta', '#111'),
            entry(2, 3, 'Alpha', '#222'),
            entry(3, 7, 'Beta', '#111'),
        ];
        expect(groupTray(tray)).toEqual([
            { projectId: 7, projectTitle: 'Beta', projectColor: '#111', entries: [tray[0], tray[2]] },
            { projectId: 3, projectTitle: 'Alpha', projectColor: '#222', entries: [tray[1]] },
        ]);
    });

    it('returns an empty list for an empty tray', () => {
        expect(groupTray([])).toEqual([]);
    });
});
