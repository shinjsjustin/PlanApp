'use strict';

const trackRepo = require('../db/repositories/trackRepo');
const waitingRepo = require('../db/repositories/waitingRepo');
const todosRepo = require('../db/repositories/todosRepo');
const tagsRepo = require('../db/repositories/reminderTagsRepo');
const cardTagsRepo = require('../db/repositories/waitingCardTagsRepo');
const projectOverviewRepo = require('../db/repositories/projectOverviewRepo');
const { localToday } = require('./localDate');
const { isPastDeadline } = require('./track');
const { badRequest, conflict, notFound } = require('./httpError');

/**
 * The work of tracking and finishing a to-do that Track's routes and later tasks
 * share. Each function takes `conn` and runs inside the caller's transaction.
 */

const DEFAULT_ZONE = 'America/Los_Angeles';
const MAX_TAG_NAME = 32;
const COMPLETE = 'complete';
const APP_SOURCE = 'planapp';

const zoneOf = async (conn, ownerId) => (await waitingRepo.getZone(conn, ownerId)) ?? DEFAULT_ZONE;

/** Today's date key in the owner's zone. */
const todayFor = async (conn, ownerId, now = new Date()) => localToday(await zoneOf(conn, ownerId), now);

const assertDeadlineNotPast = async (conn, ownerId, deadline, now) => {
    if (isPastDeadline(deadline, await todayFor(conn, ownerId, now))) throw badRequest('deadline must not be in the past');
};

const findTodoInFrontier = async (conn, todoId) => {
    const [rows] = await conn.execute(
        `SELECT t.id, t.text, t.status, t.frontier_position, s.is_frontier, p.owner_id, p.title AS project_title
         FROM todos t
         JOIN projects p ON p.id = t.project_id
         LEFT JOIN sequences s ON s.id = t.sequence_id
         WHERE t.id = ?`,
        [todoId]
    );

    return rows[0] ?? null;
};

/** Creates the mirror card for an open Frontier to-do and tags it with its project. Returns the card. */
const startTracking = async (conn, ownerId, { todoId, deadline }, now) => {
    await assertDeadlineNotPast(conn, ownerId, deadline, now);

    const todo = await findTodoInFrontier(conn, todoId);
    if (!todo || todo.owner_id !== ownerId) throw notFound('To-do');
    if (todo.status === COMPLETE) throw conflict('To-do is already complete');
    if (todo.is_frontier !== 1 && todo.frontier_position === null) throw conflict('To-do is not in the Frontier');
    if (await trackRepo.findOpenMirrorByTodo(conn, ownerId, todoId)) throw conflict('To-do is already tracked');

    const card = await trackRepo.createMirror(conn, ownerId, {
        todoId,
        title: todo.text,
        deadline,
        timeZone: await zoneOf(conn, ownerId),
    });
    const tag = await tagsRepo.findOrCreate(conn, ownerId, todo.project_title.slice(0, MAX_TAG_NAME));
    await cardTagsRepo.link(conn, card.id, tag.id);

    return card;
};

/** Ticks the to-do complete, logs todo_done as PATCH /api/todos/:id does, and closes its card. */
const finishTracking = async (conn, ownerId, { todoId, externalId, actor }) => {
    const before = await todosRepo.findById(conn, todoId);
    const todo = await todosRepo.update(conn, todoId, { status: COMPLETE });
    if (before.status !== COMPLETE) {
        await projectOverviewRepo.addChange(conn, todo.project_id, {
            kind: 'todo_done',
            text: todo.text,
            actor,
            source: APP_SOURCE,
        });
    }

    return waitingRepo.closeCard(conn, ownerId, externalId);
};

module.exports = { todayFor, assertDeadlineNotPast, startTracking, finishTracking };
