const GROUP_LABELS = ['Overdue', 'Today', 'Upcoming', 'No date'];

const groupLabel = (reminder, today) => {
    if (reminder.overdue || (reminder.dueDate && reminder.dueDate < today)) return 'Overdue';
    if (!reminder.dueDate) return 'No date';
    return reminder.dueDate === today ? 'Today' : 'Upcoming';
};

/** Splits reminders into dated groups, dropping empty ones and keeping input order. */
export const groupByDue = (reminders, today) => GROUP_LABELS
    .map((label) => ({ label, reminders: reminders.filter((reminder) => groupLabel(reminder, today) === label) }))
    .filter((group) => group.reminders.length > 0);

/** Always returns the four due lanes, empty ones included, keeping input order. */
export const lanesByDue = (reminders, today) => GROUP_LABELS.map((label) => {
    const inLane = reminders.filter((reminder) => groupLabel(reminder, today) === label);
    return { label, count: inLane.length, reminders: inLane };
});

/** The lane the phone opens on. */
export const firstLane = (lanes) => (lanes.find((lane) => lane.label === 'Overdue')?.count ? 'Overdue' : 'Today');

/** The n cards with the latest createdAt, newest first; the input is untouched. */
export const newestCards = (cards, n) => [...cards]
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0))
    .slice(0, n);
