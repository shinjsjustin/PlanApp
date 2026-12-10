// Pure helpers for the project page tabs: no React, no fetch. `now` is always
// passed in so callers and tests control the clock.
import { TODO_STATUS, sortByPosition } from './graph';
import { linkedTodos } from './frontierLinks';

export const PROJECT_TABS = ['overview', 'todos', 'thoughts'];

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const ACTORS = { justin: 'You', bourne: 'Bourne' };
const PREVIEW_LINES = 2;

/** A set `?sequence=` always means the to-dos tab; junk falls back to overview.
 *  Old `?tab=notes` links open Thoughts, which replaced Notes. */
export const tabOf = (searchParams) => {
    if (searchParams.get('sequence')) return 'todos';

    const tab = searchParams.get('tab') === 'notes' ? 'thoughts' : searchParams.get('tab');

    return PROJECT_TABS.includes(tab) ? tab : 'overview';
};

export const changeSentence = ({ kind, actor, text }) => {
    const who = ACTORS[actor] ?? actor;

    switch (kind) {
        case 'todo_done':
            return `${who} finished "${text}"`;
        case 'todo_added':
            return `${who} added "${text}"`;
        case 'blocker_added':
            return `Blocker added: ${text}`;
        case 'blocker_cleared':
            return `Blocker cleared: ${text}`;
        case 'note_saved':
            return `Note saved: "${text}"`;
        default:
            return text;
    }
};

const startOfDay = (date) => new Date(date.getFullYear(), date.getMonth(), date.getDate());

/** Whole local calendar days from `from` to `to`. */
const daysBetween = (from, to) =>
    Math.round((startOfDay(to) - startOfDay(from)) / (24 * 60 * 60 * 1000));

export const waitedLabel = (createdAt, now) => {
    const days = daysBetween(new Date(createdAt), now);

    if (days <= 0) return 'today';

    return days === 1 ? '1 day' : `${days} days`;
};

const twoDigits = (n) => String(n).padStart(2, '0');

export const changeTimeLabel = (createdAt, now) => {
    const created = new Date(createdAt);
    const days = daysBetween(created, now);

    if (days <= 0) return `${twoDigits(created.getHours())}:${twoDigits(created.getMinutes())}`;
    if (days === 1) return 'Yesterday';

    return `${MONTHS[created.getMonth()]} ${created.getDate()}`;
};

const isOpen = (todo) => todo.status !== TODO_STATUS.complete;

/** Open to-dos of one sequence by position, then open to-dos linked into the
 *  Frontier by frontier position. Each row carries its home sequence's layer title. */
export const frontierTodos = (state, sequenceId) => {
    const sequence = state.sequences[sequenceId];

    if (sequenceId == null || !sequence) return [];

    const own = sortByPosition(
        Object.values(state.todos).filter((todo) => todo.sequenceId === sequenceId && isOpen(todo))
    );
    const ownIds = new Set(own.map((todo) => todo.id));
    const linked = linkedTodos(state).filter((todo) => isOpen(todo) && !ownIds.has(todo.id));

    return [...own, ...linked].map((todo) => ({
        todo,
        layerTitle: state.layers[state.sequences[todo.sequenceId]?.layerId]?.title,
    }));
};

export const openTodoCount = (state) => Object.values(state.todos).filter(isOpen).length;

const linesOf = (text) =>
    text
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean);

export const noteTitle = (text) => linesOf(text)[0] ?? '';

export const notePreview = (text) => linesOf(text).slice(1, 1 + PREVIEW_LINES).join('\n');
