'use strict';

// A busy Reminders page: 3 gates, 36 Waiting cards and 15 open reminders, all
// dated from now so the labels (Closes, Waited, Overdue) stay true on any day.

const MS_PER_MINUTE = 60 * 1000;
const MS_PER_HOUR = 60 * MS_PER_MINUTE;
const MS_PER_DAY = 24 * MS_PER_HOUR;
const CARD_COUNT = 36;
const WEIGHTS = ['urgent', 'week', 'whenever'];
const TIME_ZONE = 'America/New_York';

const TAGS = {
    errands: { id: 1, name: 'Errands' },
    work: { id: 2, name: 'Work' },
    home: { id: 3, name: 'Home' },
};

const dayKey = (date) => {
    const pad = (n) => String(n).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
};

const dayOffsetKey = (now, days) => dayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() + days));

const buildGates = (now) => [
    { id: 'gate-1', title: 'Approve the spring release', area: 'PlanApp', outcome: null, closesAt: new Date(now.getTime() + 2 * MS_PER_HOUR).toISOString() },
    { id: 'gate-2', title: 'Sign off the vendor contract', area: 'Studio', outcome: null, closesAt: new Date(now.getTime() + 26 * MS_PER_HOUR).toISOString() },
    { id: 'gate-3', title: 'Choose the new office chairs', area: 'Home office', outcome: 'held', closesAt: new Date(now.getTime() + 50 * MS_PER_HOUR).toISOString() },
];

const EMPTY_TRAY = { lines: [], autoSendAt: null, lastBatch: null };

// A batch Bourne has received, so TrayBar shows its "Bourne got it" strip.
const SENT_TRAY = {
    lines: [],
    autoSendAt: null,
    lastBatch: { id: 'batch-1', sentAt: '2026-01-01T12:00:00.000Z', receivedAt: '2026-01-01T12:01:00.000Z', lineCount: 3 },
};

const buildCards = (now, cardCount) => Array.from({ length: cardCount }, (_, index) => ({
    id: `card-${index + 1}`,
    title: `Question ${index + 1} needs your answer`,
    body: 'A short note about what is being asked and why it matters.',
    weight: WEIGHTS[index % WEIGHTS.length],
    createdAt: new Date(now.getTime() - index * MS_PER_DAY - MS_PER_HOUR).toISOString(),
}));

const buildWaiting = ({ cardCount = CARD_COUNT, tray = EMPTY_TRAY } = {}, now = new Date()) => ({
    timeZone: TIME_ZONE,
    gates: buildGates(now),
    cards: buildCards(now, cardCount),
    tray,
});

const reminder = (id, title, dueDay, tags, now, extra = {}) => ({
    id,
    title,
    priority: 'normal',
    status: 'open',
    overdue: false,
    dueDate: dueDay === null ? null : dayOffsetKey(now, dueDay),
    dueTime: null,
    alertAt: null,
    trigger: null,
    snoozedUntil: null,
    repeat: null,
    place: null,
    subcategory: null,
    person: null,
    project: null,
    todo: null,
    tags,
    ...extra,
});

// Four Overdue, three Today, four Upcoming, four No date; 4 untagged.
const buildReminders = (now = new Date()) => {
    const { errands, work, home } = TAGS;
    const late = { overdue: true };

    return [
        reminder(1, 'Return the library books', -3, [errands], now, late),
        reminder(2, 'Send the quarterly report', -2, [work], now, { ...late, priority: 'high' }),
        reminder(3, 'Renew the car registration', -1, [], now, late),
        reminder(4, 'Fix the leaking tap', -5, [home], now, late),
        reminder(5, 'Pick up the dry cleaning', 0, [errands], now),
        reminder(6, 'Prepare the Monday standup', 0, [work], now),
        reminder(7, 'Water the plants', 0, [], now),
        reminder(8, 'Book the dentist', 3, [], now),
        reminder(9, 'Buy a birthday present', 5, [errands], now),
        reminder(10, 'Review the design draft', 6, [work], now),
        reminder(11, 'Clean the gutters', 9, [home], now),
        reminder(12, 'Sort the garage shelves', null, [home], now),
        reminder(13, 'Read the lease terms', null, [], now),
        reminder(14, 'Plan the summer trip', null, [work, home], now),
        reminder(15, 'Try the new bakery', null, [errands], now),
    ];
};

module.exports = { CARD_COUNT, SENT_TRAY, buildReminders, buildWaiting };
