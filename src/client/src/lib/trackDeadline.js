// Pure rules for the Track deadline dialog and for Tray drops on the Track.

export const TRACK_DROP_ID = 'track-timeline';
const TRAY_PREFIX = 'tray-';

export const trayDragId = (todoId) => `${TRAY_PREFIX}${todoId}`;

/** An error message for a deadline that cannot be saved, else null. Keys compare as text. */
export const deadlineError = (value, today) => {
    if (!value) return 'Pick a deadline.';
    if (value < today) return 'The deadline cannot be in the past.';
    return null;
};

export const defaultDeadline = (today) => today;

/** {todoId} when a Tray entry is dropped on the Track, otherwise null. */
export const dropIntent = (activeId, overId) => {
    if (overId !== TRACK_DROP_ID) return null;
    if (typeof activeId !== 'string' || !activeId.startsWith(TRAY_PREFIX)) return null;
    return { todoId: Number(activeId.slice(TRAY_PREFIX.length)) };
};
