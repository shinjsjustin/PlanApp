'use strict';

const express = require('express');
const { z } = require('zod');

const asyncRoute = require('../lib/asyncRoute');
const waitingRepo = require('../db/repositories/waitingRepo');
const gatesRepo = require('../db/repositories/gatesRepo');
const { actorOf } = require('../lib/projectOverview');
const { sweep } = require('../lib/waitingSweep');
const { DEFAULT_TIME_ZONE } = require('../lib/gateClose');
const { HttpError, notFound } = require('../lib/httpError');
const { externalIdSchema, gatePutSchema, gatePatchSchema, pressSchema, toGate } = require('../lib/waiting');
const { withTransaction } = require('../db/unitOfWork');

/**
 * Waiting gates: Bourne opens them and Justin answers them. Mounted at
 * `/api/waiting/gates`. Like the rest of Waiting, each request validates first,
 * then sweeps the caller in the same transaction before its own work.
 */

const router = express.Router();

const emptyBodySchema = z.strictObject({});

const inSweep = (ownerId, work) =>
    withTransaction(async (conn) => {
        const now = new Date();
        await sweep(conn, ownerId, now);
        return work(conn, now);
    });

const assertFuture = (closesAt, now) => {
    if (closesAt !== undefined && Date.parse(closesAt) <= now.getTime()) {
        throw new HttpError(422, 'closesAt must be in the future');
    }
};

// PUT /api/waiting/gates/:id
router.put(
    '/:id',
    asyncRoute(async (req, res) => {
        const actor = actorOf(req);
        const id = externalIdSchema.parse(req.params.id);
        const body = gatePutSchema.parse(req.body ?? {});
        const ownerId = req.user.id;

        const { row, created } = await inSweep(ownerId, async (conn, now) => {
            assertFuture(body.closesAt, now);
            const timeZone = (await waitingRepo.getZone(conn, ownerId)) ?? DEFAULT_TIME_ZONE;

            return gatesRepo.openGate(conn, ownerId, id, body, { actor, now, timeZone });
        });

        res.sendData({ gate: toGate(row) }, created ? 201 : 200);
    })
);

// PATCH /api/waiting/gates/:id
router.patch(
    '/:id',
    asyncRoute(async (req, res) => {
        const actor = actorOf(req);
        const id = externalIdSchema.parse(req.params.id);
        const patch = gatePatchSchema.parse(req.body ?? {});
        const ownerId = req.user.id;

        const row = await inSweep(ownerId, (conn, now) => {
            assertFuture(patch.closesAt, now);
            return gatesRepo.editGate(conn, ownerId, id, { ...patch, closesAt: patch.closesAt && new Date(patch.closesAt) }, { actor, now });
        });
        if (!row) throw notFound('Gate');

        res.sendData({ gate: toGate(row) });
    })
);

// POST /api/waiting/gates/:id/close
router.post(
    '/:id/close',
    asyncRoute(async (req, res) => {
        const actor = actorOf(req);
        const id = externalIdSchema.parse(req.params.id);
        emptyBodySchema.parse(req.body ?? {});
        const ownerId = req.user.id;

        const row = await inSweep(ownerId, (conn, now) => gatesRepo.closeGate(conn, ownerId, id, { actor, now }));
        if (!row) throw notFound('Gate');

        res.sendData({ gate: toGate(row) });
    })
);

// POST /api/waiting/gates/:id/press
router.post(
    '/:id/press',
    asyncRoute(async (req, res) => {
        const actor = actorOf(req);
        const id = externalIdSchema.parse(req.params.id);
        const { choice, reason } = pressSchema.parse(req.body ?? {});
        const ownerId = req.user.id;

        const row = await inSweep(ownerId, async (conn, now) => {
            const gate = await gatesRepo.findGate(conn, ownerId, id);
            if (!gate) return null;
            // The sweep already assumed any unheld gate past its close time, so closed covers both cases.
            if (gate.status === 'closed') throw new HttpError(409, 'gate_closed');

            return gatesRepo.press(conn, ownerId, id, { choice, reason, actor, now });
        });
        if (!row) throw notFound('Gate');

        res.sendData({ gate: toGate(row) });
    })
);

module.exports = router;
