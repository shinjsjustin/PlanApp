'use strict';

const { request: playwrightRequest } = require('@playwright/test');
const { createUser, deleteUserByEmail } = require('../e2e/database');
const { dataOf, todayTitle } = require('../e2e/helpers');
const { apiUrl } = require('./session');
const combinationsDeck = require('./fixtures/combinationsDeck.json');
const recipeDeck = require('./fixtures/recipeDeck.json');

const VISUAL_USER = {
    name: 'Visual Tester',
    email: 'visual@example.test',
    password: 'visual-password-1234',
};

const LONG_LAYER_NAME = 'Structural analysis and load testing of the main rotor assembly';
const ONE_HOUR = 60;
const AT_TWO_PM = 840;
const AT_HALF_PAST_TWO = 870;
const DUE_AT_THREE_PM = '15:00';
const LONG_REMINDER_TITLE =
    'Collect the signed customs paperwork and confirm the rotor assembly shipment with the front desk';

const LONG_CHORE_NAME =
    'Wipe down the inside of every kitchen cabinet and reorganise the pantry shelves';

const ERRANDS_TAG = 'Errands';
const WORK_TAG = 'Work';

const DAY_ROLLOVER_HOUR = 4;

const LIVED_MOMENTS = [
    { startMinutes: 420, durationMinutes: 60, title: 'Morning prayer', category: 'god', detail: 'Quiet time before the house wakes up.' },
    { startMinutes: 540, durationMinutes: 120, title: 'Deep work block', category: 'work', detail: 'Rotor assembly drawings.' },
    { startMinutes: 600, durationMinutes: 120, title: 'Family call overlapping', category: 'family', detail: 'Caught up with everyone at home.' },
    { startMinutes: 780, durationMinutes: 120, title: 'Long build session', category: 'building', detail: 'Assembled the test stand.' },
    { startMinutes: 800, durationMinutes: 30, title: 'Covered quick fix', category: 'rest', detail: 'Tightened one loose bolt.' },
    { startMinutes: 960, durationMinutes: 10, title: 'Ten minute stretch', category: 'rest', detail: 'Stretched the back.' },
    { startMinutes: 1000, durationMinutes: 30, title: 'Drive to office', category: 'drive' },
    {
        startMinutes: 1080, durationMinutes: 90, title: 'Evening reading', category: 'god',
        detail: 'Finished chapter three.\nSecond line: notes for the weekend.',
        chatTicks: [1100, 1140],
    },
];

const RHYTHM_ZONE = 'America/Los_Angeles';
const MS_PER_HOUR = 3600 * 1000;
const RHYTHM_ANCHORS = [
    { id: 'wake', title: 'Wake', description: null, time: '06:30', days: 'daily' },
    { id: 'gym', title: 'Gym', description: null, time: '17:30', days: ['mon', 'wed', 'fri'] },
    { id: 'journal', title: 'Journal', description: null, time: '21:00', days: 'daily', enabled: false },
];

/** Gates around `now`: an open one over two days, a held one inside today, and a green one that must not show. */
const rhythmGates = (now = Date.now()) => {
    const at = (hours) => new Date(now + hours * MS_PER_HOUR).toISOString();
    return [
        { id: 'visual-open', title: 'Plan the week', kind: 'plan', opensAt: at(-18), closesAt: at(18), state: 'open', hubUrl: 'https://hub.example.test/plan' },
        { id: 'visual-held', title: 'Held review', kind: 'game_plan', opensAt: at(-0.5), closesAt: at(0.5), state: 'held', hubUrl: null },
        { id: 'visual-green', title: 'Green gate hidden', kind: 'content', opensAt: at(2), closesAt: at(3), state: 'green', hubUrl: null },
    ];
};

const pad = (value) => String(value).padStart(2, '0');

/** Today as YYYY-MM-DD in local time, like the seed's other "today" values. */
const localToday = (now = new Date()) =>
    `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;

/** The lived day for `now`: the lived day rolls over at 04:00, so earlier hours belong to yesterday. */
const livedToday = (now = new Date()) =>
    now.getHours() < DAY_ROLLOVER_HOUR ? localDayOffset(-1, now) : localToday(now);

/** A local date `days` away from today, as YYYY-MM-DD. */
const localDayOffset = (days, now = new Date()) =>
    localToday(new Date(now.getFullYear(), now.getMonth(), now.getDate() + days));

const WAITING_CARDS = [
    { id: 'visual-venue', title: 'Pick a venue for the family dinner', weight: 'urgent', area: 'Events', body: 'Two places are free on Saturday. Both seat twelve.', link: 'https://example.test/venues' },
    { id: 'visual-quote', title: 'Answer the contractor about the quote', weight: 'week', area: 'House', body: 'The quote is 12 percent over the first estimate.', link: 'https://example.test/quote' },
    { id: 'visual-photos', title: 'Choose photos for the album', weight: 'whenever', area: 'Family', body: 'Forty photos are ready to look at.', link: 'https://example.test/photos' },
];

/** Two more cards: Justin answers them in the seed, so the tray holds two lines. */
const TRAY_CARDS = [
    { id: 'visual-tray-done', title: 'Confirm the rotor bearings arrived', weight: 'week', area: 'Work', body: 'The box came on Tuesday.', link: 'https://example.test/bearings' },
    { id: 'visual-tray-reply', title: 'Choose a colour for the study', weight: 'whenever', area: 'House', body: 'Three paint samples are on the wall.', link: 'https://example.test/paint' },
];

/** Three gates: one closing in about 3 hours, one in about 90 minutes, and one pressed hold. */
const waitingGates = () => [
    { id: 'visual-gate-plan', title: 'Plan the trip to Seoul', kind: 'plan', area: 'Travel', ahead: 'Book the flights for the 12th.', ifNothing: 'The flights are booked anyway.', closesAt: new Date(Date.now() + 3 * MS_PER_HOUR).toISOString() },
    { id: 'visual-gate-game', title: 'Game plan for next week', kind: 'game_plan', area: 'Work', ahead: 'Start the rotor test on Monday.', ifNothing: 'The test starts on Monday.', closesAt: new Date(Date.now() + 1.5 * MS_PER_HOUR).toISOString() },
    { id: 'visual-gate-held', title: 'Budget review', kind: 'problem_phase', area: 'Money', ahead: 'Move savings to the new account.', ifNothing: 'The savings are moved.', closesAt: new Date(Date.now() + 5 * MS_PER_HOUR).toISOString() },
];

/** Fills Waiting through the API: Bourne's cards and gates, one gate held. */
const seedWaiting = async (send) => {
    await send('put', 'waiting/settings', { timeZone: RHYTHM_ZONE });
    for (const { id, ...card } of WAITING_CARDS) await send('put', `waiting/cards/${id}`, card, AS_BOURNE);
    for (const { id, ...card } of TRAY_CARDS) await send('put', `waiting/cards/${id}`, card, AS_BOURNE);
    await send('post', 'waiting/cards/visual-tray-done/done', {});
    await send('post', 'waiting/cards/visual-tray-reply/reply', { text: 'The second sample, please.' });
    for (const { id, ...gate } of waitingGates()) await send('put', `waiting/gates/${id}`, gate, AS_BOURNE);
    await send('post', 'waiting/gates/visual-gate-held/press', { choice: 'hold' });
};

const OLDER_FRONTIER_DAYS = 14;
const AS_BOURNE = { 'X-Actor': 'bourne' };

/** Fills the project's Overview and Notes tabs through the API, so the shots show every card. */
const seedOverview = async (send, projectId, layerId) => {
    const base = `projects/${projectId}`;

    await send('put', `${base}/purpose`, {
        purpose: 'Build and ship the rotor assembly to Western Digital, on time and inside budget.',
    });
    await send('post', `${base}/blockers`, { title: 'Waiting on the rotor bearings', detail: 'Supplier quoted two weeks.' });
    await send('post', `${base}/blockers`, { title: 'Need sign-off on the test stand', detail: null });

    const newest = await send('post', `layers/${layerId}/sequences`, {});
    await send('patch', `sequences/${newest.id}`, { title: `Frontier ${todayTitle()}` });
    const older = await send('post', `layers/${layerId}/sequences`, {});
    await send('patch', `sequences/${older.id}`, {
        title: `Frontier ${todayTitle(new Date(Date.now() - OLDER_FRONTIER_DAYS * 24 * 3600 * 1000))}`,
    });

    const newestTodos = [];
    for (const text of ['Order the bearings', 'Mount the rotor on the stand', 'Run the balance test']) {
        newestTodos.push(await send('post', `${base}/todos`, { text, sequenceId: newest.id }));
    }
    await send('post', `${base}/todos`, { text: 'Draft the first plan', sequenceId: older.id });
    await send('post', `${base}/todos`, { text: 'Measure the rotor', sequenceId: older.id });
    await send('patch', `todos/${newestTodos[0].id}`, { status: 'complete' });

    await send('post', `${base}/notes`, { text: 'Supplier call\nThey can ship the bearings on the 12th if we pay for air freight.' });
    await send('post', `${base}/notes`, { text: 'Test stand ideas\nUse the steel frame from the garage.\nCheck the bolt sizes first.' });

    await send('post', `${base}/changes`, { text: 'Checked supplier prices', source: 'bourne-nightly' }, AS_BOURNE);
};

// Days before today for each logged starter card, chosen so the body shows bright (Row),
// half-faded (Push-up) and grey (Squat) muscles. Calf raise stays unlogged so calves start grey.
const BODY_LOGS = [
    { name: 'Row', daysAgo: 1, entry: { sets: 3, amount: 10, pounds: 25 } },
    { name: 'Push-up', daysAgo: 6, entry: { sets: 3, amount: 15 } },
    { name: 'Squat', daysAgo: 12, entry: { sets: 4, amount: 8, pounds: 95 } },
];

/** Creates the starter body cards and logs some of them through the API. */
const seedBody = async (send) => {
    const { created } = await send('post', 'body/seed');
    for (const { name, daysAgo, entry } of BODY_LOGS) {
        const card = created.find((candidate) => candidate.name === name);
        await send('post', `body/cards/${card.id}/entries`, { ...entry, on: localDayOffset(-daysAgo) });
    }
};

/**
 * Recreates the visual user in the test database and fills it, through the API,
 * with data that exercises the awkward layouts. Returns the user's token.
 */
const seedLocal = async () => {
    await deleteUserByEmail(VISUAL_USER.email);
    await createUser(VISUAL_USER);

    const api = await playwrightRequest.newContext({ baseURL: `${apiUrl()}/` });

    try {
        const login = await (
            await api.post('auth/login', {
                data: { email: VISUAL_USER.email, password: VISUAL_USER.password },
            })
        ).json();

        if (!login.token) throw new Error('Seeding failed: no token for the visual user');

        const headers = {
            Authorization: `Bearer ${login.token}`,
            'X-Time-Zone': Intl.DateTimeFormat().resolvedOptions().timeZone,
        };
        const send = async (method, url, data, extraHeaders = {}) =>
            dataOf(await api[method](url, { headers: { ...headers, ...extraHeaders }, data }));

        // Grey project: a title and nothing else.
        await send('post', 'projects', { title: 'Empty grey project' });

        const project = await send('post', 'projects', {
            title: 'Western Digital rotor build',
            description: 'A realistic project with dated work and open to-dos.',
        });
        const graph = await send('get', `projects/${project.id}`);
        const layerId = graph.layers[0].id;

        await send('patch', `layers/${layerId}`, { title: LONG_LAYER_NAME });

        const sequence = await send('post', `layers/${layerId}/sequences`, {});
        await send('patch', `sequences/${sequence.id}`, { title: todayTitle() });

        await send('post', `projects/${project.id}/todos`, {
            text: 'Pack the order',
            sequenceId: sequence.id,
        });
        await send('post', `projects/${project.id}/todos`, {
            text: 'Call the customer about delivery',
            sequenceId: sequence.id,
        });
        await send('post', `projects/${project.id}/todos`, { text: 'Loose unorganized to-do' });

        await seedOverview(send, project.id, layerId);

        const day = await send('post', 'calendar/days', {});
        await send('post', 'calendar/notes', {
            dayId: day.id, text: 'Last chance to deliver to Western Digital',
            startMinutes: AT_TWO_PM, durationMinutes: ONE_HOUR,
        });
        await send('post', 'calendar/notes', {
            dayId: day.id, text: 'Overlapping reminder about the parts order',
            startMinutes: AT_HALF_PAST_TWO, durationMinutes: ONE_HOUR,
        });

        const headOffice = await send('post', 'places', {
            name: 'Head office', address: '1 Main St, Springfield', kind: 'client',
        });
        const subcategory = await send('post', 'reminder-subcategories', {
            placeId: headOffice.id, name: 'Front desk',
        });
        const today = localToday();
        await send('post', 'reminders', {
            title: LONG_REMINDER_TITLE,
            placeId: headOffice.id,
            subcategoryId: subcategory.id,
            dueDate: today,
            dueTime: DUE_AT_THREE_PM,
            priority: 'high',
        });
        const dateOnly = await send('post', 'reminders', { title: `Date only: ${LONG_REMINDER_TITLE}`, dueDate: today });
        await send('post', `reminders/${dateOnly.id}/tags`, { name: ERRANDS_TAG });
        await send('post', 'reminders', { title: `Yesterday: ${LONG_REMINDER_TITLE}`, dueDate: localDayOffset(-1) });
        const tomorrow = await send('post', 'reminders', { title: `Tomorrow: ${LONG_REMINDER_TITLE}`, dueDate: localDayOffset(1) });
        await send('post', `reminders/${tomorrow.id}/tags`, { name: ERRANDS_TAG });
        const noPlace = await send('post', 'reminders', { title: `No place: ${LONG_REMINDER_TITLE}` });
        await send('post', `reminders/${noPlace.id}/tags`, { name: WORK_TAG });
        const finished = await send('post', 'reminders', { title: 'Send the signed rotor invoice', placeId: headOffice.id });
        await send('post', `reminders/${finished.id}/done`, {});
        await send('post', 'people', {
            name: 'Ada Lovelace',
            company: 'Analytical Engines Ltd',
            phones: [{ label: 'mobile', number: '+1 555 0100' }],
        });
        await send('post', 'people', {
            name: 'Grace Hopper',
            phones: [{ label: 'office', number: '(555) 010-0199' }, { label: '', number: '5550100' }],
        });
        const markDone = (chore, on, by) => send('post', `chores/${chore.id}/done`, { on, by });
        const overdue = await send('post', 'chores', { name: 'Clean bathrooms', area: 'Bathroom', window: { min: 7, max: 10 } });
        await markDone(overdue, localDayOffset(-20), 'Justin');
        const due = await send('post', 'chores', { name: 'Vacuum floors', area: 'Living room', window: { min: 3, max: 5 } });
        await markDone(due, localDayOffset(-4), 'Jacklin');
        const upcoming = await send('post', 'chores', { name: 'Change bedding', window: { min: 7, max: 14 } });
        await markDone(upcoming, today, 'Justin');
        await send('post', 'chores', { name: LONG_CHORE_NAME, area: 'Kitchen', window: { min: 30, max: 60 } });
        const archived = await send('post', 'chores', { name: 'Defrost freezer', window: { min: 90, max: 120 } });
        await send('post', `chores/${archived.id}/archive`);
        await send('put', `lived/days/${livedToday()}`, { moments: LIVED_MOMENTS });
        await send('put', 'rhythm/zone', { timeZone: RHYTHM_ZONE });
        for (const { id, ...anchor } of RHYTHM_ANCHORS) await send('put', `rhythm/anchors/${id}`, anchor);
        for (const { id, ...gate } of rhythmGates()) await send('put', `rhythm/gates/${id}`, gate);
        await seedWaiting(send);
        await seedBody(send);
        await send('post', 'combinations/import', combinationsDeck);
        await send('post', 'combinations/import', recipeDeck);

        return login.token;
    } finally {
        await api.dispose();
    }
};

module.exports = { seedLocal };
