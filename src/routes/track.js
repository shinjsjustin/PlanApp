'use strict';

const express = require('express');
const { z } = require('zod');

const asyncRoute = require('../lib/asyncRoute');
const trackRepo = require('../db/repositories/trackRepo');
const waitingRepo = require('../db/repositories/waitingRepo');
const todosRepo = require('../db/repositories/todosRepo');
const { actorOf } = require('../lib/projectOverview');
const { externalIdSchema } = require('../lib/rhythm');
const { createSchema, patchSchema, toTrayItem, toTrackItem } = require('../lib/track');
const { assertDeadlineNotPast, startTracking, finishTracking, todayFor } = require('../lib/trackSync');
const { notFound } = require('../lib/httpError');
const { withTransaction } = require('../db/unitOfWork');

/**
 * Track: Frontier to-dos with a deadline, each mirrored by a justin card on the
 * Waiting page. Mounted at `/api/track` behind `isAuth`; each request first pops
 * the caller's items past their deadline back to the Tray.
 */

const router = express.Router();

const emptyBodySchema = z.strictObject({});

const inTrack = (ownerId, work) =>
    withTransaction(async (conn) => {
        const now = new Date();
        await trackRepo.popExpired(conn, ownerId, now);
        return work(conn, now);
    });

const itemById = async (conn, ownerId, externalId) =>
    (await trackRepo.listTracked(conn, ownerId)).find((row) => row.external_id === externalId);

const itemOrFail = async (conn, ownerId, externalId) => {
    const item = await itemById(conn, ownerId, externalId);
    if (!item) throw notFound('Item');
    return item;
};

// GET /api/track
router.get(
    '/',
    asyncRoute(async (req, res) => {
        const ownerId = req.user.id;

        const data = await inTrack(ownerId, async (conn, now) => ({
            today: await todayFor(conn, ownerId, now),
            tray: (await trackRepo.listTray(conn, ownerId)).map(toTrayItem),
            items: (await trackRepo.listTracked(conn, ownerId)).map(toTrackItem),
        }));

        res.sendData(data);
    })
);

// POST /api/track/items
router.post(
    '/items',
    asyncRoute(async (req, res) => {
        const body = createSchema.parse(req.body ?? {});
        const ownerId = req.user.id;

        const item = await inTrack(ownerId, async (conn, now) => {
            const card = await startTracking(conn, ownerId, body, now);
            return toTrackItem(await itemById(conn, ownerId, card.external_id));
        });

        res.sendData({ item }, 201);
    })
);

// PATCH /api/track/items/:id
router.patch(
    '/items/:id',
    asyncRoute(async (req, res) => {
        const id = externalIdSchema.parse(req.params.id);
        const { deadline } = patchSchema.parse(req.body ?? {});
        const ownerId = req.user.id;

        const item = await inTrack(ownerId, async (conn, now) => {
            await itemOrFail(conn, ownerId, id);
            await assertDeadlineNotPast(conn, ownerId, deadline, now);
            await waitingRepo.updateJustinCard(conn, ownerId, id, { dueDate: deadline });
            return toTrackItem(await itemById(conn, ownerId, id));
        });

        res.sendData({ item });
    })
);

// DELETE /api/track/items/:id
router.delete(
    '/items/:id',
    asyncRoute(async (req, res) => {
        const id = externalIdSchema.parse(req.params.id);
        const ownerId = req.user.id;

        await inTrack(ownerId, async (conn) => {
            const item = await itemOrFail(conn, ownerId, id);
            await waitingRepo.removeCard(conn, ownerId, id);
            // Untracking returns the to-do to the Tray open, even if it was ticked meanwhile.
            await todosRepo.update(conn, item.todo_id, { status: 'incomplete' });
        });

        res.sendData({ id, deleted: true });
    })
);

// POST /api/track/items/:id/done
router.post(
    '/items/:id/done',
    asyncRoute(async (req, res) => {
        const id = externalIdSchema.parse(req.params.id);
        emptyBodySchema.parse(req.body ?? {});
        const actor = actorOf(req);
        const ownerId = req.user.id;

        const item = await inTrack(ownerId, async (conn) => {
            const row = await itemOrFail(conn, ownerId, id);
            await finishTracking(conn, ownerId, { todoId: row.todo_id, externalId: id, actor });
            return toTrackItem(row);
        });

        res.sendData({ item });
    })
);

module.exports = router;
