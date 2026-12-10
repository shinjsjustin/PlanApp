'use strict';

const express = require('express');
const { z } = require('zod');

const asyncRoute = require('../lib/asyncRoute');
const assertOwnership = require('../middleware/assertOwnership');
const assertSequenceInProject = require('../lib/assertSequenceInProject');
const projectOverviewRepo = require('../db/repositories/projectOverviewRepo');
const sequencesRepo = require('../db/repositories/sequencesRepo');
const todosRepo = require('../db/repositories/todosRepo');
const trackRepo = require('../db/repositories/trackRepo');
const { HttpError, badRequest, conflict, notFound } = require('../lib/httpError');
const { actorOf } = require('../lib/projectOverview');
const { toTodo } = require('../lib/serializers');
const {
    idSchema,
    parseId,
    requireSomeField,
    todoNoteSchema,
    todoStatusSchema,
    todoTextSchema,
} = require('../lib/validation');
const { withTransaction } = require('../db/unitOfWork');

/**
 * To-do mutations (spec section 4.4). Mounted at `/api/todos` behind `isAuth`;
 * creating one lives on the project router, since a new to-do is addressed by
 * the project it joins rather than by a to-do that already exists.
 *
 * The idea the whole file rests on: `sequence_id IS NULL` is not a missing
 * value, it is the unorganized panel. That makes the panel an ordered list like
 * any other, which is why one move endpoint covers filing a to-do into a
 * sequence, reordering it there, and sending it back out again.
 */

const router = express.Router();

const APP_SOURCE = 'planapp';
const COMPLETE = 'complete';

const PATCHABLE_FIELDS = ['text', 'status', 'note', 'placeId'];

const updateTodoSchema = requireSomeField(
    z.object({
        text: todoTextSchema.optional(),
        status: todoStatusSchema.optional(),
        note: todoNoteSchema.optional(),
        placeId: idSchema.nullable().optional(),
    }),
    PATCHABLE_FIELDS
);

/**
 * `sequenceId` is required rather than optional, even though null is a legal
 * value: a body that simply left it out must not be read as "unorganize this",
 * which would quietly pull a to-do out of the sequence it was filed in.
 */
const moveTodoSchema = z.object({
    sequenceId: idSchema.nullable(),
    position: z
        .number({ error: 'position must be an integer of 0 or more' })
        .int('position must be an integer of 0 or more')
        .min(0, 'position must be an integer of 0 or more'),
});

const linkTodoSchema = z.object({
    position: z
        .number({ error: 'position must be an integer of 0 or more' })
        .int('position must be an integer of 0 or more')
        .min(0, 'position must be an integer of 0 or more'),
});

/**
 * `position` is checked against the target list by the reindexing helpers, which
 * raise a `RangeError` for an index outside it. That is a caller mistake — a
 * stale client naming a slot in a list that has since shrunk — so it answers 400
 * here rather than reaching the error handler as a server fault.
 *
 * The repository validates the index before writing anything and the whole move
 * runs in a transaction, so a rejected move leaves both lists untouched.
 */
const moveOrReject = async (conn, id, placement) => {
    try {
        return await todosRepo.move(conn, id, placement);
    } catch (err) {
        if (err instanceof RangeError) throw badRequest(`position: ${err.message}`);

        throw err;
    }
};

// PATCH /api/todos/:id — reword it, or tick it complete or blocked. Nothing has
// to be re-derived afterwards: a sequence's status is computed from its to-dos
// on every render, so there is no stored status to keep in step (spec 4.3).
router.patch(
    '/:id',
    asyncRoute(async (req, res) => {
        const id = parseId(req.params.id);
        const patch = updateTodoSchema.parse(req.body ?? {});
        const actor = actorOf(req);

        const todo = await withTransaction(async (conn) => {
            const project = await assertOwnership(conn, 'todo', id, req.user.id);
            const before = await todosRepo.findById(conn, id);

            if (typeof patch.placeId === 'number') {
                await assertOwnership(conn, 'place', patch.placeId, req.user.id);
            }

            const updated = await todosRepo.update(conn, id, patch);

            if (updated && patch.status === COMPLETE && before.status !== COMPLETE) {
                await projectOverviewRepo.addChange(conn, project.id, {
                    kind: 'todo_done',
                    text: updated.text,
                    actor,
                    source: APP_SOURCE,
                });
                await trackRepo.closeMirrorsOfTodo(conn, id);
            }

            return updated;
        });

        if (!todo) throw notFound('To-do');

        res.sendData(toTodo(todo));
    })
);

// PUT /api/todos/:id/move — put this to-do at this position in this list.
// Filing one in, reordering it, and sending it back to the unorganized panel are
// the same operation over two ordered lists, so they are one endpoint. Both the
// source and the destination are reindexed inside a single transaction.
router.put(
    '/:id/move',
    asyncRoute(async (req, res) => {
        const id = parseId(req.params.id);
        const { sequenceId, position } = moveTodoSchema.parse(req.body ?? {});

        const todo = await withTransaction(async (conn) => {
            const project = await assertOwnership(conn, 'todo', id, req.user.id);

            if (sequenceId !== null) {
                await assertSequenceInProject(conn, sequenceId, project.id, req.user.id);
            }

            return moveOrReject(conn, id, { sequenceId, position });
        });

        if (!todo) throw notFound('To-do');

        res.sendData(toTodo(todo));
    })
);

/**
 * The Frontier routes answer 404 for a to-do that is not yours, the same as for
 * one that does not exist, so a link attempt does not reveal other owners' ids.
 */
const assertTodoOwned = async (conn, id, userId) => {
    try {
        return await assertOwnership(conn, 'todo', id, userId);
    } catch (err) {
        if (err instanceof HttpError && err.status === 403) throw notFound('To-do');

        throw err;
    }
};

// PUT /api/todos/:id/frontier — link this to-do into the project's Frontier at a
// position among the linked ones. It stays in its own list; nothing is moved.
router.put(
    '/:id/frontier',
    asyncRoute(async (req, res) => {
        const id = parseId(req.params.id);
        const { position } = linkTodoSchema.parse(req.body ?? {});

        const todo = await withTransaction(async (conn) => {
            const project = await assertTodoOwned(conn, id, req.user.id);
            const frontier = await sequencesRepo.findFrontier(conn, project.id);
            if (!frontier) throw conflict('This project has no Frontier sequence');

            const existing = await todosRepo.findById(conn, id);
            if (existing?.sequence_id === frontier.id) {
                throw badRequest('A to-do filed in the Frontier is already there');
            }

            try {
                return await todosRepo.link(conn, id, position);
            } catch (err) {
                if (err instanceof RangeError) throw badRequest(`position: ${err.message}`);

                throw err;
            }
        });

        if (!todo) throw notFound('To-do');

        res.sendData(toTodo(todo));
    })
);

// DELETE /api/todos/:id/frontier — unlink it; the other links close the gap.
router.delete(
    '/:id/frontier',
    asyncRoute(async (req, res) => {
        const id = parseId(req.params.id);

        const todo = await withTransaction(async (conn) => {
            await assertTodoOwned(conn, id, req.user.id);

            return todosRepo.unlink(conn, id);
        });

        if (!todo) throw notFound('To-do');

        res.sendData(toTodo(todo));
    })
);

// DELETE /api/todos/:id — closes the gap it leaves in whichever list held it.
router.delete(
    '/:id',
    asyncRoute(async (req, res) => {
        const id = parseId(req.params.id);

        const deleted = await withTransaction(async (conn) => {
            await assertOwnership(conn, 'todo', id, req.user.id);

            return todosRepo.remove(conn, id);
        });

        if (!deleted) throw notFound('To-do');

        res.sendData({ id });
    })
);

module.exports = router;
