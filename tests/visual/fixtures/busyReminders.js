'use strict';

// A busy Reminders page: 3 gates and 37 Waiting cards, all
// dated from now so the labels (Closes, Waited, Overdue) stay true on any day.

const MS_PER_MINUTE = 60 * 1000;
const MS_PER_HOUR = 60 * MS_PER_MINUTE;
const MS_PER_DAY = 24 * MS_PER_HOUR;
const CARD_COUNT = 37;
const WEIGHTS = ['urgent', 'week', 'whenever'];
const TIME_ZONE = 'America/New_York';

const TAGS = {
    errands: { id: 1, name: 'Errands' },
    work: { id: 2, name: 'Work' },
    home: { id: 3, name: 'Home' },
};

const OWNERS = ['bourne', 'justin'];
const TAG_CYCLE = [[TAGS.errands], [TAGS.work], [TAGS.home], [], [TAGS.errands, TAGS.work]];
const DUE_TIME = '09:30';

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

// Justin's cards carry tags and every other one a date; Bourne's carry a weight.
const buildCards = (now, cardCount) => Array.from({ length: cardCount }, (_, index) => {
    const owner = OWNERS[index % OWNERS.length];
    const isJustin = owner === 'justin';
    const own = Math.floor(index / OWNERS.length);
    return {
        id: `card-${index + 1}`,
        owner,
        title: `Question ${index + 1} needs your answer`,
        body: 'A quick note on what is asked.',
        weight: WEIGHTS[index % WEIGHTS.length],
        createdAt: new Date(now.getTime() - index * MS_PER_DAY - MS_PER_HOUR).toISOString(),
        tags: isJustin ? TAG_CYCLE[own % TAG_CYCLE.length] : [],
        dueDate: isJustin && own % 2 === 0 ? dayOffsetKey(now, own % 7) : null,
        dueTime: isJustin && own % 2 === 0 ? DUE_TIME : null,
    };
});

const buildWaiting = ({ cardCount = CARD_COUNT, tray = EMPTY_TRAY } = {}, now = new Date()) => ({
    timeZone: TIME_ZONE,
    gates: buildGates(now),
    cards: buildCards(now, cardCount),
    tray,
});

module.exports = { CARD_COUNT, SENT_TRAY, buildWaiting };
