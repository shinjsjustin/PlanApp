'use strict';

const express = require('express');
const { z } = require('zod');

const asyncRoute = require('../lib/asyncRoute');
const waitingRepo = require('../db/repositories/waitingRepo');
const trackRepo = require('../db/repositories/trackRepo');
const { finishTracking } = require('../lib/trackSync');
const gatesRepo = require('../db/repositories/gatesRepo');
const cardTagsRepo = require('../db/repositories/waitingCardTagsRepo');
const tagsRepo = require('../db/repositories/reminderTagsRepo');
const assertOwnership = require('../middleware/assertOwnership');
const { actorOf } = require('../lib/projectOverview');
const { sweep, AUTO_SEND_MS } = require('../lib/waitingSweep');
const { badRequest, conflict, notFound } = require('../lib/httpError');
const {
    externalIdSchema,
    cardPutSchema,
    justinCardSchema,
    justinCardPatchSchema,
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

const MAX_TAG_NAME = 32;

const tagNameSchema = z.strictObject({
    name: z.string({ error: 'name is required' }).trim().min(1, 'name is required').max(MAX_TAG_NAME),
});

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

// A new question on an answered card would be saved but never shown. The lock holds off an answer until the write commits.
const refuseAnsweredCard = async (conn, ownerId, externalId) => {
    const card = await waitingRepo.findCard(conn, ownerId, externalId);
    if (!card) return;
    const status = await waitingRepo.lockCardStatus(conn, card.id);
    if (status !== null && status !== 'open') throw conflict('Card was already answered; use a new id');
};

const toCardWithTags = async (conn, row) => toCard(row, (await cardTagsRepo.tagsForCards(conn, [row.id])).get(row.id) ?? []);

const cardsWithTags = async (conn, rows) => {
    const tagsByCard = await cardTagsRepo.tagsForCards(
        conn,
        rows.map((row) => row.id)
    );
    return rows.map((row) => toCard(row, tagsByCard.get(row.id) ?? []));
};

const cardOrFail = async (conn, ownerId, id) => {
    const card = await waitingRepo.findCard(conn, ownerId, id);
    if (!card) throw notFound('Card');
    return card;
};

const justinCardOrFail = async (conn, ownerId, id) => {
    const card = await waitingRepo.findCard(conn, ownerId, id);
    if (!card) throw notFound('Card');
    if (card.card_owner !== 'justin') throw conflict('Not a Justin card');
    return card;
};

/**
 * Keeps a card from holding a time without a date once the patch lands on the
 * stored card: clearing the date clears the time, and a time needs a date.
 */
const withDueTimeFollowingDate = (current, patch) => {
    if (patch.dueDate === null) return { ...patch, dueTime: null };
    const dueDate = patch.dueDate !== undefined ? patch.dueDate : current.due_date;
    if (patch.dueTime && !dueDate) throw badRequest('dueTime requires dueDate');
    return patch;
};

/** The to-do id behind an open mirror card, or null for any other card. */
const mirrorTodoId = async (conn, ownerId, externalId) => {
    const item = (await trackRepo.listTracked(conn, ownerId)).find((row) => row.external_id === externalId);
    return item ? item.todo_id : null;
};

const assertPlaceOwned = async (conn, ownerId, placeId) => {
    if (placeId != null) await assertOwnership(conn, 'place', placeId, ownerId);
};

const linkTagsByName = async (conn, ownerId, cardId, names) => {
    for (const name of names) {
        const tag = await tagsRepo.findOrCreate(conn, ownerId, name);
        await cardTagsRepo.link(conn, cardId, tag.id);
    }
};

// GET /api/waiting
router.get(
    '/',
    asyncRoute(async (req, res) => {
        actorOf(req);
        const ownerId = req.user.id;

        const data = await inSweep(ownerId, async (conn, now) => {
            const lines = await waitingRepo.listTray(conn, ownerId);
            const newestLine = lines[lines.length - 1];
            const lastBatch = await waitingRepo.findLastBatch(conn, ownerId);

            return {
                timeZone: (await waitingRepo.getZone(conn, ownerId)) ?? DEFAULT_TIME_ZONE,
                gates: (await gatesRepo.listOpenGates(conn, ownerId)).map(toGate),
                cards: sortCards(await cardsWithTags(conn, await waitingRepo.listOpenCards(conn, ownerId, now))),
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

        const { row, created } = await inSweep(ownerId, async (conn) => {
            await refuseAnsweredCard(conn, ownerId, id);
            return waitingRepo.upsertCard(conn, ownerId, id, body, actor);
        });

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

// POST /api/waiting/cards
router.post(
    '/cards',
    asyncRoute(async (req, res) => {
        actorOf(req);
        const body = justinCardSchema.parse(req.body ?? {});
        const ownerId = req.user.id;

        const card = await inSweep(ownerId, async (conn) => {
            await assertPlaceOwned(conn, ownerId, body.placeId);
            const timeZone = (await waitingRepo.getZone(conn, ownerId)) ?? DEFAULT_TIME_ZONE;
            const row = await waitingRepo.createJustinCard(conn, ownerId, { ...body, timeZone });
            await linkTagsByName(conn, ownerId, row.id, body.tags ?? []);

            return toCardWithTags(conn, row);
        });

        res.sendData({ card }, 201);
    })
);

// PATCH /api/waiting/cards/:id
router.patch(
    '/cards/:id',
    asyncRoute(async (req, res) => {
        actorOf(req);
        const id = externalIdSchema.parse(req.params.id);
        const { tags, ...body } = justinCardPatchSchema.parse(req.body ?? {});
        const ownerId = req.user.id;

        const card = await inSweep(ownerId, async (conn) => {
            const current = await justinCardOrFail(conn, ownerId, id);
            const patch = withDueTimeFollowingDate(current, body);
            // A Track bar needs an end, so a mirror card keeps its deadline.
            if (patch.dueDate === null && (await mirrorTodoId(conn, ownerId, id)) !== null) {
                throw badRequest('A tracked card needs a dueDate');
            }
            await assertPlaceOwned(conn, ownerId, patch.placeId);
            const row = await waitingRepo.updateJustinCard(conn, ownerId, id, patch);

            if (tags) {
                for (const old of (await cardTagsRepo.tagsForCards(conn, [current.id])).get(current.id) ?? []) {
                    await cardTagsRepo.unlink(conn, current.id, old.id);
                }
                await linkTagsByName(conn, ownerId, current.id, tags);
                await tagsRepo.removeOrphans(conn, ownerId);
            }

            return toCardWithTags(conn, row);
        });

        res.sendData({ card });
    })
);

// POST /api/waiting/cards/:id/done and /reply
const trayCardRoute = (kind, schema) =>
    asyncRoute(async (req, res) => {
        const actor = actorOf(req);
        const id = externalIdSchema.parse(req.params.id);
        const body = schema.parse(req.body ?? {});
        const ownerId = req.user.id;

        const reply = await inSweep(ownerId, async (conn) => {
            const card = await openCardOrFail(conn, ownerId, id);
            if (card.card_owner === 'justin' && kind === 'done') {
                // Justin's own cards never reach Bourne, so Done closes quietly with no tray line.
                const todoId = await mirrorTodoId(conn, ownerId, id);
                if (todoId !== null) {
                    return { card: await toCardWithTags(conn, await finishTracking(conn, ownerId, { todoId, externalId: id, actor })) };
                }
                return { card: await toCardWithTags(conn, await waitingRepo.closeCard(conn, ownerId, id)) };
            }

            const replyText = body.text ?? null;
            const line = await waitingRepo.addTrayLine(conn, ownerId, card.id, kind, trayLine(kind, toCard(card), replyText), replyText);

            return { trayLine: toTrayLine(line) };
        });

        res.sendData(reply);
    });

router.post('/cards/:id/done', trayCardRoute('done', emptyBodySchema));
router.post('/cards/:id/reply', trayCardRoute('reply', replySchema));

// POST /api/waiting/cards/:id/tags
router.post(
    '/cards/:id/tags',
    asyncRoute(async (req, res) => {
        actorOf(req);
        const id = externalIdSchema.parse(req.params.id);
        const { name } = tagNameSchema.parse(req.body ?? {});
        const ownerId = req.user.id;

        const { card, isLinkedNow } = await inSweep(ownerId, async (conn) => {
            const row = await cardOrFail(conn, ownerId, id);
            const tag = await tagsRepo.findOrCreate(conn, ownerId, name);
            const linked = await cardTagsRepo.link(conn, row.id, tag.id);

            return { card: await toCardWithTags(conn, row), isLinkedNow: linked };
        });

        res.sendData({ card }, isLinkedNow ? 201 : 200);
    })
);

// DELETE /api/waiting/cards/:id/tags/:tagId
router.delete(
    '/cards/:id/tags/:tagId',
    asyncRoute(async (req, res) => {
        actorOf(req);
        const id = externalIdSchema.parse(req.params.id);
        const tagId = numericIdSchema.parse(req.params.tagId);
        const ownerId = req.user.id;

        const card = await inSweep(ownerId, async (conn) => {
            const row = await cardOrFail(conn, ownerId, id);
            if (!(await cardTagsRepo.unlink(conn, row.id, tagId))) throw notFound('Tag');
            await tagsRepo.removeOrphans(conn, ownerId);

            return toCardWithTags(conn, row);
        });

        res.sendData({ card });
    })
);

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
