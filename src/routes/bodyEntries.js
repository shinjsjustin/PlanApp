'use strict';

const express = require('express');

const asyncRoute = require('../lib/asyncRoute');
const assertOwnership = require('../middleware/assertOwnership');
const bodyCardsRepo = require('../db/repositories/bodyCardsRepo');
const bodyEntriesRepo = require('../db/repositories/bodyEntriesRepo');
const { entryCreateSchema, entryPatchSchema, rangeSchema, toBodyEntry, toCard } = require('../lib/bodyCards');
const { conflict, notFound } = require('../lib/httpError');
const { localToday, timeZoneOf } = require('../lib/localDate');
const { actorOf } = require('../lib/projectOverview');
const { parseId } = require('../lib/validation');
const { withTransaction } = require('../db/unitOfWork');

/** Logged entries under an exercise card, used by `./body`. */

const router = express.Router();

const todayOf = (req) => localToday(timeZoneOf(req));

// Loads an owned card in a transaction, applying `action` to its id.
const withOwnedCard = (req, action) => {
    const id = parseId(req.params.id);

    return withTransaction(async (conn) => {
        await assertOwnership(conn, 'bodyCard', id, req.user.id);

        return action(conn, id);
    });
};

const findCard = async (conn, id) => {
    // The card can vanish between the ownership check and the read.
    const card = await bodyCardsRepo.findById(conn, id);
    if (!card) throw notFound('Card');

    return card;
};

// Runs `action` on an entry that must sit under the owned card in the path.
const withOwnedEntry = (req, action) => {
    const entryId = parseId(req.params.entryId);

    return withOwnedCard(req, async (conn, id) => {
        const entry = await bodyEntriesRepo.findById(conn, entryId);
        if (!entry || entry.card_id !== id) throw notFound('Entry');

        return { ...(await action(conn, entryId)), card: await findCard(conn, id) };
    });
};

// GET /api/body/entries?from=&to=
router.get(
    '/entries',
    asyncRoute(async (req, res) => {
        const { from, to } = rangeSchema.parse(req.query);

        const rows = await withTransaction((conn) => bodyEntriesRepo.listByRange(conn, req.user.id, from, to));

        res.sendData({ entries: rows.map((row) => toBodyEntry(row)) });
    })
);

// POST /api/body/cards/:id/entries
router.post(
    '/cards/:id/entries',
    asyncRoute(async (req, res) => {
        const today = todayOf(req);
        const { on = today, ...fields } = entryCreateSchema(today).parse(req.body ?? {});
        const actor = actorOf(req);

        const { entry, card } = await withOwnedCard(req, async (conn, id) => {
            const current = await findCard(conn, id);
            if (current.archived_at !== null) throw conflict('Archived cards cannot be logged');

            const created = await bodyEntriesRepo.create(conn, {
                ...fields, cardId: id, doneOn: on, measure: current.measure, actor,
            });

            return { entry: created, card: await findCard(conn, id) };
        });

        res.sendData({ entry: toBodyEntry(entry, card.name), card: toCard(card, today) }, 201);
    })
);

// GET /api/body/cards/:id/entries
router.get(
    '/cards/:id/entries',
    asyncRoute(async (req, res) => {
        const { rows, card } = await withOwnedCard(req, async (conn, id) => ({
            card: await findCard(conn, id),
            rows: await bodyEntriesRepo.listByCard(conn, id),
        }));

        res.sendData({ entries: rows.map((row) => toBodyEntry(row, card.name)) });
    })
);

// PATCH /api/body/cards/:id/entries/:entryId
router.patch(
    '/cards/:id/entries/:entryId',
    asyncRoute(async (req, res) => {
        const today = todayOf(req);
        const { on, ...fields } = entryPatchSchema(today).parse(req.body ?? {});

        const { entry, card } = await withOwnedEntry(req, async (conn, entryId) => ({
            entry: await bodyEntriesRepo.update(conn, entryId, { ...fields, doneOn: on }),
        }));

        res.sendData({ entry: toBodyEntry(entry, card.name), card: toCard(card, today) });
    })
);

// DELETE /api/body/cards/:id/entries/:entryId
router.delete(
    '/cards/:id/entries/:entryId',
    asyncRoute(async (req, res) => {
        const { entryId, card } = await withOwnedEntry(req, async (conn, entryId) => {
            await bodyEntriesRepo.remove(conn, entryId);

            return { entryId };
        });

        res.sendData({ id: entryId, card: toCard(card, todayOf(req)) });
    })
);

module.exports = router;
module.exports.todayOf = todayOf;
module.exports.withOwnedCard = withOwnedCard;
