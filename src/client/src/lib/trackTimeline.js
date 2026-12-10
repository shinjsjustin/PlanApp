// Track timeline geometry: each tracked to-do is a bar from the day it was
// tracked to the end of its deadline day. Pure; day maths reuse choreSchedule.

import { timelineRange, dayPercent } from './choreSchedule';
import { todayKey } from './dates';

export { dayPercent, nowPercent, dayMarks, weekMarks } from './choreSchedule';

const FULL = 100;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

const toUtc = (key) => {
    const [year, month, day] = key.split('-').map(Number);

    return Date.UTC(year, month - 1, day);
};

const clamp = (value) => Math.min(FULL, Math.max(0, value));

/** The Chores range, stretched so the farthest deadline day still fits. */
export const trackRange = (today, items) => {
    const base = timelineRange(today);
    const farthest = items.reduce((max, { dueDate }) => (dueDate > max ? dueDate : max), '');
    if (!farthest) return base;

    const daysNeeded = Math.round((toUtc(farthest) - toUtc(base.start)) / MS_PER_DAY) + 1;

    return { ...base, days: Math.max(base.days, daysNeeded) };
};

/** The browser-local 'YYYY-MM-DD' of an ISO instant. */
export const startKey = (trackedAt) => todayKey(new Date(trackedAt));

/** Bar geometry in percent. No tone: a missed deadline returns the item to the Tray. */
export const trackBar = (item, range) => {
    const dayWidth = FULL / range.days;
    const rawStart = dayPercent(startKey(item.trackedAt), range);
    const rawEnd = dayPercent(item.dueDate, range) + dayWidth;
    const left = clamp(rawStart);

    return {
        left,
        width: clamp(rawEnd) - left,
        cutStart: rawStart < 0,
        cutEnd: rawEnd > FULL,
    };
};

/** Tray entries grouped by project, groups and entries in the server's order. */
export const groupTray = (tray) => {
    const groups = new Map();

    tray.forEach((entry) => {
        const { projectId, projectTitle, projectColor } = entry;
        const group = groups.get(projectId) ?? { projectId, projectTitle, projectColor, entries: [] };
        groups.set(projectId, { ...group, entries: [...group.entries, entry] });
    });

    return [...groups.values()];
};
