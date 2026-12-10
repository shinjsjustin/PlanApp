'use strict';

const { isOverdue } = require('./reminderSchedule');
const { dueStatus } = require('./choreStatus');

/**
 * Database rows out, API payloads in — one place that decides what the client
 * sees. Columns like `owner_id` stay server-side, and snake_case becomes
 * camelCase at the boundary rather than leaking through the whole frontend.
 */

/**
 * `todo_count` and `completed_todo_count` come from the aggregate queries in
 * `projectsRepo`; MySQL returns SUM() as a string, so both are coerced here.
 * A row selected without them counts as zero.
 */
const toProject = (row) => ({
    id: row.id,
    title: row.title,
    description: row.description ?? null,
    color: row.color ?? null,
    todoCount: Number(row.todo_count ?? 0),
    completedTodoCount: Number(row.completed_todo_count ?? 0),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
});

const toLayer = (row) => ({
    id: row.id,
    projectId: row.project_id,
    title: row.title,
    position: row.position,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
});

/**
 * `is_blocked` and `is_collapsed` are tinyints, so they arrive as 0 or 1. Both
 * become real booleans here — the client tests `isBlocked` directly in
 * `sequenceStatus`, and `0` being falsy is not something to rely on across a
 * JSON boundary.
 */
const toSequence = (row) => ({
    id: row.id,
    projectId: row.project_id,
    layerId: row.layer_id,
    title: row.title,
    description: row.description ?? null,
    isBlocked: Boolean(row.is_blocked),
    isCollapsed: Boolean(row.is_collapsed),
    isFrontier: Boolean(row.is_frontier),
    owner: row.owner,
    placeId: row.place_id ?? null,
    position: row.position,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
});

/**
 * `sequenceId: null` is the unorganized panel, not a missing value. `completedAt`
 * is null for anything not complete, and is the moment of the tick rather than
 * of the last edit — the DONE group on a sequence card dates its rows from it.
 */
const toTodo = (row) => ({
    id: row.id,
    projectId: row.project_id,
    sequenceId: row.sequence_id ?? null,
    text: row.text,
    note: row.note ?? null,
    status: row.status,
    completedAt: row.completed_at ?? null,
    frontierPosition: row.frontier_position ?? null,
    placeId: row.place_id ?? null,
    position: row.position,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
});

/** A dated sequence on a project card, with the to-dos it holds (done ones too). */
const toDatedSequence = (row, date, todos) => ({
    id: row.id,
    title: row.title,
    date,
    owner: row.owner,
    description: row.description ?? null,
    isBlocked: Boolean(row.is_blocked),
    layerId: row.layer_id,
    visitMinutes: row.visit_minutes ?? null,
    todos: todos.map((todo) => ({
        id: todo.id,
        text: todo.text,
        status: todo.status,
        position: todo.position,
        visitMinutes: todo.visit_minutes ?? null,
    })),
});

/**
 * A day carries no title: it is identified by where it sits and when it was
 * made. `owner_id` stays server-side like every other ownership column.
 */
const toCalendarDay = (row) => ({
    id: row.id,
    date: row.date ?? null,
    position: row.position,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
});

/**
 * One booking, with the display data the day column needs folded in.
 *
 * A day column has to draw a name, tick a bubble and link to a project and a
 * sequence, and it cannot get those from the right-hand pool: a to-do leaves the
 * pool when it is completed, while its booking stays on screen. The booking must
 * retain its own display data; completion does not remove the booking.
 *
 * `sequenceId` is null when the to-do has since been returned to the unorganized
 * panel — `todos.sequence_id` is nullable, and nothing stops a to-do being
 * unfiled on the project page after it was booked here. The row still comes
 * back; the query reaches `sequences` through a LEFT JOIN for that reason.
 *
 * Times are integer minutes from midnight, never clock strings. Formatting is
 * the client's business.
 */
const toSequenceBooking = (row) => ({
    id: row.id,
    dayId: row.day_id,
    kind: 'sequence',
    todoId: null,
    sequenceId: row.booked_sequence_id,
    text: row.sequence_title,
    status: null,
    projectId: row.project_id,
    projectTitle: row.project_title,
    sequenceTitle: row.sequence_title,
    placeId: row.place_id ?? null,
    startMinutes: row.start_minutes,
    durationMinutes: row.duration_minutes,
});

const toTodoBooking = (row) => ({
    id: row.id,
    dayId: row.day_id,
    todoId: row.todo_id,
    text: row.text,
    status: row.status,
    projectId: row.project_id,
    projectTitle: row.project_title,
    sequenceId: row.sequence_id ?? null,
    sequenceTitle: row.sequence_title ?? null,
    placeId: row.place_id ?? null,
    startMinutes: row.start_minutes,
    durationMinutes: row.duration_minutes,
});

// A booking with no to-do is a sequence's (see `toSequenceBooking`).
const toCalendarItem = (row) => (row.todo_id === null ? toSequenceBooking(row) : toTodoBooking(row));

/**
 * One note on its way to the browser.
 *
 * Narrower than `toCalendarItem`, which has to carry a project and a sequence so
 * a booking can draw itself after leaving the pool. A note belongs to nothing
 * but its day and carries its own text, so there is nothing to join and nothing
 * to pass through.
 *
 * No timestamps: nothing in the UI shows when a note was written. No lane
 * either — that is derived in the browser from the day's notes (decision 5).
 *
 * Times are integer minutes from midnight, never clock strings, matching every
 * other calendar serializer.
 */
const toCalendarNote = (row) => ({
    id: row.id,
    dayId: row.day_id,
    text: row.text,
    startMinutes: row.start_minutes,
    durationMinutes: row.duration_minutes,
});

/** An imported Google event; `all_day` is a tinyint, so it becomes a boolean. */
const toCalendarEvent = (row) => ({
    id: row.id,
    dayId: row.day_id,
    googleEventId: row.google_event_id,
    title: row.title,
    allDay: Boolean(row.all_day),
    startMinutes: row.start_minutes,
    durationMinutes: row.duration_minutes,
    location: row.location ?? null,
});

/** `owner_id` stays server-side. */
const toThought = (row) => ({
    id: row.id,
    text: row.text,
    createdAt: row.created_at,
});

/** A project's thoughts; with no row yet they read as empty at version 0. */
const toProjectThoughts = (project, row) => ({
    projectId: project.id,
    projectTitle: project.title,
    text: row?.text ?? '',
    version: row?.version ?? 0,
    updatedAt: row?.updated_at ?? null,
});

/** `owner_id` stays server-side; the 0/1 flag becomes a boolean. */
const toPlace = (row) => ({
    id: row.id,
    name: row.name,
    address: row.address,
    kind: row.kind,
    notes: row.notes,
    visitMinutes: row.visit_minutes,
    isDefaultStart: Boolean(row.is_default_start),
});

const toReminderSubcategory = (row) => ({
    id: row.id,
    placeId: row.place_id,
    name: row.name,
});

// A JSON column arrives parsed or, on some drivers, as a string.
const parseJsonColumn = (value) => (typeof value === 'string' ? JSON.parse(value) : value);

/**
 * `contact_groups` is a SET, so it arrives as a comma-joined string ('' for
 * none). `owner_id` stays server-side.
 */
const toPerson = (row) => ({
    id: row.id,
    name: row.name,
    company: row.company ?? null,
    role: row.role ?? null,
    emails: parseJsonColumn(row.emails),
    phones: parseJsonColumn(row.phones),
    groups: row.contact_groups ? row.contact_groups.split(',') : [],
    notes: row.notes ?? null,
    place:
        row.place_id == null
            ? null
            : { id: row.place_id, name: row.place_name, address: row.place_address },
    leemacClientId: row.leemac_client_id ?? null,
    leemacClientName: row.leemac_client_name ?? null,
});

const link = (id, label) => (id == null ? null : { id, label });

const pad = (n) => String(n).padStart(2, '0');

// DATE columns arrive as local-midnight Dates by default, or strings on some drivers.
const toDateKey = (value) => {
    if (value == null) return null;
    if (typeof value === 'string') return value.slice(0, 10);
    return `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}`;
};

// TIME columns arrive as 'HH:MM:SS'.
const toClock = (value) => (value == null ? null : value.slice(0, 5));

const toIso = (value) => (value == null ? null : new Date(value).toISOString());

/**
 * `owner_id` and `repeated_from_id` stay server-side. `repeat_weekdays` is a
 * SET, so it arrives comma-joined ('' for none). Dates and times are formatted
 * here so the shape does not depend on driver date settings.
 */
const toReminder = (row, now = new Date()) => {
    const reminder = {
        id: row.id,
        title: row.title,
        place: link(row.place_id, row.place_name),
        subcategory: link(row.subcategory_id, row.subcategory_name),
        person: link(row.person_id, row.person_name),
        project: link(row.project_id, row.project_title),
        todo: link(row.todo_id, row.todo_text),
        dueDate: toDateKey(row.due_date),
        dueTime: toClock(row.due_time),
        timeZone: row.time_zone,
        alertAt: toIso(row.alert_at),
        trigger: row.location_trigger,
        priority: row.priority,
        status: row.status,
        snoozedUntil: toIso(row.snoozed_until),
        closedAt: toIso(row.closed_at),
        repeat: {
            rule: row.repeat_rule,
            every: row.repeat_every ?? null,
            weekdays: row.repeat_weekdays ? row.repeat_weekdays.split(',') : [],
        },
        tags: row.tags ?? [],
        createdAt: toIso(row.created_at),
        updatedAt: toIso(row.updated_at),
    };

    return { ...reminder, overdue: isOverdue(reminder, now) };
};

const toChore = (row, today) => ({
    id: row.id,
    name: row.name,
    area: row.area ?? null,
    window: { min: row.window_min, max: row.window_max },
    notes: row.notes ?? null,
    archived: row.archived_at != null,
    archivedAt: toIso(row.archived_at),
    lastDone: row.last_done_on == null ? null : { on: row.last_done_on, by: row.last_done_by },
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
    ...dueStatus(
        { windowMin: row.window_min, windowMax: row.window_max, lastDoneOn: row.last_done_on ?? null },
        today
    ),
});

const toChoreLog = (row) => ({
    id: row.id,
    choreId: row.chore_id,
    on: row.done_on,
    by: row.done_by,
    createdAt: toIso(row.created_at),
});

module.exports = {
    toChore,
    toChoreLog,
    toCalendarDay,
    toCalendarEvent,
    toCalendarItem,
    toCalendarNote,
    toLayer,
    toDatedSequence,
    toPerson,
    toPlace,
    toProject,
    toReminder,
    toReminderSubcategory,
    toProjectThoughts,
    toSequence,
    toThought,
    toTodo,
};
