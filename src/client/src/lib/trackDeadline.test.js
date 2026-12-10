import { TRACK_DROP_ID, defaultDeadline, deadlineError, trayDragId, dropIntent } from './trackDeadline';

const TODAY = '2026-10-20';

describe('deadlineError', () => {
    test.each([
        ['', true],
        [null, true],
        ['2026-10-19', true],
        ['2025-12-31', true],
        ['2026-10-20', false],
        ['2026-10-21', false],
        ['2027-01-01', false],
    ])('deadline %p refused: %p', (value, isRefused) => {
        expect(Boolean(deadlineError(value, TODAY))).toBe(isRefused);
    });
});

describe('defaultDeadline', () => {
    test('is today', () => {
        expect(defaultDeadline(TODAY)).toBe('2026-10-20');
    });
});

describe('dropIntent', () => {
    test('maps a Tray entry dropped on the Track to its to-do', () => {
        expect(dropIntent(trayDragId(12), TRACK_DROP_ID)).toEqual({ todoId: 12 });
    });

    test.each([
        ['dropped on nothing', trayDragId(12), null],
        ['dropped on something else', trayDragId(12), 'gap-3-0'],
        ['not a Tray entry', 'card-12', TRACK_DROP_ID],
        ['no active id', null, TRACK_DROP_ID],
    ])('is null when %s', (_name, activeId, overId) => {
        expect(dropIntent(activeId, overId)).toBeNull();
    });
});
