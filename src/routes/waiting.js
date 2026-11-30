'use strict';

const express = require('express');
const { z } = require('zod');

const asyncRoute = require('../lib/asyncRoute');
const waitingRepo = require('../db/repositories/waitingRepo');
const gatesRepo = require('../db/repositories/gatesRepo');
const { actorOf } = require('../lib/projectOverview');
const { sweep, AUTO_SEND_MS } = require('../lib/waitingSweep');
const { conflict, notFound } = require('../lib/httpError');
const {
    externalIdSchema,
    cardPutSchema,
    replySchema,
    laterSchema,
    settingsSchema,
    sinceSchema,
    trayLine,
    sortCards,
    toCard,
    toTrayLine,
    toGate,
    toEvent,
    toBatch,
} = require('../lib/waiting');
const { withTransaction } = require('../db/unitOfWork');

/**
 * Waiting on you: Justin's page and Bourne share cards, the tray and batches
 * with one JWT. Mounted at `/api/waiting` behind `isAuth`; every query is scoped
 * to the caller. Each request validates first, then sweeps the caller's tray and
 * gates in the same transaction before its own work.
 */

const DEFAULT_TIME_ZONE = 'America/Los_Angeles';

const router = express.Router();

router.use('/gates', require('./waitingGates'));

const numericIdSchema = z
    .string()
    .regex(/^\d+$/, 'id must be a whole number')
    .transform(Number)
    .refine(Number.isSafeInteger, 'id is too large');

const emptyBodySchema = z.strictObject({});

const toBatchWire = (batch) => toBatch(batch, batch.lines.map(toTrayLine));

// Sweeps the caller first, so every handler sees auto-sent trays and settled gates.
const inSweep = (ownerId, work) =>
    withTransaction(async (conn) => {
        const now = new Date();
        await sweep(conn, ownerId, now);
        return work(conn, now);
    });

const openCardOrFail = async (conn, ownerId, id) => {
    const card = await waitingRepo.findCard(conn, ownerId, id);
    if (!card) throw notFound('Card');
    if (card.status !== 'open') throw conflict('Card is not open');
    return card;
};

// GET /api/waiting
router.get(
    '/',
    asyncRoute(async (req, res) => {
        const ownerId = req.user.id;

        const data = await inSweep(ownerId, async (conn, now) => {
            const lines = await waitingRepo.listTray(conn, ownerId);
            const newestLine = lines[lines.length - 1];
            const batches = await waitingRepo.listUnreceivedBatches(conn, ownerId);
            const lastBatch = batches[batches.length - 1];

            return {
                timeZone: (await waitingRepo.getZone(conn, ownerId)) ?? DEFAULT_TIME_ZONE,
                gates: (await gatesRepo.listOpenGates(conn, ownerId)).map(toGate),
                cards: sortCards((await waitingRepo.listOpenCards(conn, ownerId, now)).map(toCard)),
                tray: {
                    lines: lines.map(toTrayLine),
                    autoSendAt: newestLine ? new Date(Date.parse(newestLine.created_at) + AUTO_SEND_MS).toISOString() : null,
                    lastBatch: lastBatch ? toBatchWire(lastBatch) : null,
                },
            };
        });

        res.sendData(data);
    })
);

// GET /api/waiting/feed?since=
router.get(
    '/feed',
    asyncRoute(async (req, res) => {
        actorOf(req);
        const { since } = sinceSchema.parse(req.query);
        const ownerId = req.user.id;

        const data = await inSweep(ownerId, async (conn) => {
            const changed = await gatesRepo.eventsSince(conn, ownerId, since);

            return {
                cursor: changed.cursor,
                events: changed.events.map(toEvent),
                batches: (await waitingRepo.listUnreceivedBatches(conn, ownerId)).map(toBatchWire),
            };
        });

        res.sendData(data);
    })
);

// PUT /api/waiting/settings
router.put(
    '/settings',
    asyncRoute(async (req, res) => {
        actorOf(req);
        const { timeZone } = settingsSchema.parse(req.body ?? {});
        const ownerId = req.user.id;

        await inSweep(ownerId, (conn) => waitingRepo.setZone(conn, ownerId, timeZone));

        res.sendData({ timeZone });
    })
);

// PUT /api/waiting/cards/:id
router.put(
    '/cards/:id',
    asyncRoute(async (req, res) => {
        const actor = actorOf(req);
        const id = externalIdSchema.parse(req.params.id);
        const body = cardPutSchema.parse(req.body ?? {});
        const ownerId = req.user.id;

        const { row, created } = await inSweep(ownerId, (conn) => waitingRepo.upsertCard(conn, ownerId, id, body, actor));

        res.sendData({ card: toCard(row), created }, created ? 201 : 200);
    })
);

// DELETE /api/waiting/cards/:id
router.delete(
    '/cards/:id',
    asyncRoute(async (req, res) => {
        actorOf(req);
        const id = externalIdSchema.parse(req.params.id);
        const ownerId = req.user.id;

        const removed = await inSweep(ownerId, (conn) => waitingRepo.removeCard(conn, ownerId, id));
        if (!removed) throw notFound('Card');

        res.sendData({ id, deleted: true });
    })
);

// POST /api/waiting/cards/:id/done and /reply
const trayCardRoute = (kind, schema) =>
    asyncRoute(async (req, res) => {
        actorOf(req);
        const id = externalIdSchema.parse(req.params.id);
        const body = schema.parse(req.body ?? {});
        const ownerId = req.user.id;

        const line = await inSweep(ownerId, async (conn) => {
            const card = await openCardOrFail(conn, ownerId, id);
            const cardView = toCard(card);
            const replyText = body.text ?? null;

            return waitingRepo.addTrayLine(conn, ownerId, card.id, kind, trayLine(kind, cardView, replyText), replyText);
        });

        res.sendData({ trayLine: toTrayLine(line) });
    });

router.post('/cards/:id/done', trayCardRoute('done', emptyBodySchema));
router.post('/cards/:id/reply', trayCardRoute('reply', replySchema));

// POST /api/waiting/cards/:id/later
router.post(
    '/cards/:id/later',
    asyncRoute(async (req, res) => {
        const actor = actorOf(req);
        const id = externalIdSchema.parse(req.params.id);
        const { until } = laterSchema.parse(req.body ?? {});
        const ownerId = req.user.id;

        const row = await inSweep(ownerId, (conn) => waitingRepo.snoozeCard(conn, ownerId, id, until, actor));
        if (!row) throw notFound('Card');

        res.sendData({ card: toCard(row) });
    })
);

// DELETE /api/waiting/tray/:lineId
router.delete(
    '/tray/:lineId',
    asyncRoute(async (req, res) => {
        actorOf(req);
        const lineId = numericIdSchema.parse(req.params.lineId);
        const ownerId = req.user.id;

        await inSweep(ownerId, async (conn) => {
            // Undo is refused for a sent line, but the repo reports that and a stranger's line alike as false.
            const [rows] = await conn.execute('SELECT batch_id FROM waiting_tray_lines WHERE owner_id = ? AND id = ?', [
                ownerId,
                lineId,
            ]);
            if (rows.length === 0) throw notFound('Tray line');
            if (rows[0].batch_id !== null) throw conflict('Line was already sent');

            await waitingRepo.undoTrayLine(conn, ownerId, lineId);
        });

        res.sendData({ id: lineId, deleted: true });
    })
);

// POST /api/waiting/tray/send
router.post(
    '/tray/send',
    asyncRoute(async (req, res) => {
        actorOf(req);
        emptyBodySchema.parse(req.body ?? {});
        const ownerId = req.user.id;

        // Batches are sent by the page ('justin') or the sweep ('auto'); sent_by has no Bourne value.
        const batch = await inSweep(ownerId, (conn, now) => waitingRepo.sendTray(conn, ownerId, 'justin', now));
        if (!batch) throw conflict('Tray is empty');

        res.sendData({ batch: toBatchWire(batch) }, 201);
    })
);

// POST /api/waiting/batches/:id/received
router.post(
    '/batches/:id/received',
    asyncRoute(async (req, res) => {
        actorOf(req);
        const id = numericIdSchema.parse(req.params.id);
        emptyBodySchema.parse(req.body ?? {});
        const ownerId = req.user.id;

        const batch = await inSweep(ownerId, (conn, now) => waitingRepo.markReceived(conn, ownerId, id, now));
        if (!batch) throw notFound('Batch');

        res.sendData({ batch: toBatchWire(batch) });
    })
);

module.exports = router;
