'use strict';

const express = require('express');

const asyncRoute = require('../lib/asyncRoute');
const assertOwnership = require('../middleware/assertOwnership');
const bodyCardsRepo = require('../db/repositories/bodyCardsRepo');
const starterBodyCards = require('../lib/starterBodyCards');
const { createSchema, patchSchema, toCard } = require('../lib/bodyCards');
const { areaStatuses } = require('../lib/bodyStatus');
const { conflict, notFound } = require('../lib/httpError');
const { localToday, timeZoneOf } = require('../lib/localDate');
const { parseId } = require('../lib/validation');
const { withTransaction } = require('../db/unitOfWork');

/**
 * Body: exercise cards and the muscle areas they light. Mounted at `/api/body`
 * behind `isAuth`.
 */

const router = express.Router();

const DUPLICATE_ENTRY = 'ER_DUP_ENTRY';

// Names are unique per owner, archived cards included.
const rejectDuplicate = async (action) => {
    try {
        return await action();
    } catch (error) {
        if (error.code === DUPLICATE_ENTRY) throw conflict('You already have a card with this name');
        throw error;
    }
};

const todayOf = (req) => localToday(timeZoneOf(req));

// Loads an owned card in a transaction, applying `action` to its id.
const withOwnedCard = (req, action) => {
    const id = parseId(req.params.id);

    return withTransaction(async (conn) => {
        await assertOwnership(conn, 'bodyCard', id, req.user.id);

        return action(conn, id);
    });
};

const respondWithCard = (req, res, row) => {
    // The card can vanish between the ownership check and the write.
    if (!row) throw notFound('Card');

    res.sendData(toCard(row, todayOf(req)));
};

// GET /api/body
router.get(
    '/',
    asyncRoute(async (req, res) => {
        const rows = await withTransaction((conn) => bodyCardsRepo.listByOwner(conn, req.user.id));

        const today = todayOf(req);
        const areas = areaStatuses(
            rows.map(({ main, secondary, last_done_on: lastDoneOn }) => ({ main, secondary, lastDoneOn })),
            today
        );
        const byName = [...rows].sort((a, b) => a.name.localeCompare(b.name));
        const cardsWhere = (isArchived) =>
            byName.filter((row) => (row.archived_at !== null) === isArchived).map((row) => toCard(row, today));

        res.sendData({ today, areas, cards: cardsWhere(false), archived: cardsWhere(true) });
    })
);

// POST /api/body/cards
router.post(
    '/cards',
    asyncRoute(async (req, res) => {
        const fields = createSchema.parse(req.body ?? {});

        const row = await rejectDuplicate(() =>
            withTransaction((conn) => bodyCardsRepo.create(conn, { ownerId: req.user.id, ...fields }))
        );

        res.sendData(toCard(row, todayOf(req)), 201);
    })
);

// POST /api/body/seed
router.post(
    '/seed',
    asyncRoute(async (req, res) => {
        const result = await withTransaction(async (conn) => {
            const existing = await bodyCardsRepo.listIdentitiesByOwner(conn, req.user.id);
            const usedKeys = new Set(existing.map((card) => card.starter_key));
            const usedNames = new Set(existing.map((card) => card.name.toLowerCase()));
            const isNew = (starter) => !usedKeys.has(starter.key) && !usedNames.has(starter.name.toLowerCase());

            const created = [];
            for (const { key, ...starter } of starterBodyCards.filter(isNew)) {
                created.push(
                    await bodyCardsRepo.create(conn, { ownerId: req.user.id, starterKey: key, ...starter })
                );
            }

            return { created, skipped: starterBodyCards.filter((s) => !isNew(s)).map((s) => s.name) };
        });

        const today = todayOf(req);
        res.sendData({ created: result.created.map((row) => toCard(row, today)), skipped: result.skipped });
    })
);

// GET /api/body/cards/:id
router.get(
    '/cards/:id',
    asyncRoute(async (req, res) => {
        respondWithCard(req, res, await withOwnedCard(req, (conn, id) => bodyCardsRepo.findById(conn, id)));
    })
);

// PATCH /api/body/cards/:id
router.patch(
    '/cards/:id',
    asyncRoute(async (req, res) => {
        const patch = patchSchema.parse(req.body ?? {});

        const row = await rejectDuplicate(() =>
            withOwnedCard(req, (conn, id) => bodyCardsRepo.update(conn, id, patch))
        );

        respondWithCard(req, res, row);
    })
);

// POST /api/body/cards/:id/archive and /restore
const archiveRoute = (isArchived) =>
    asyncRoute(async (req, res) => {
        respondWithCard(req, res, await withOwnedCard(req, (conn, id) => bodyCardsRepo.setArchived(conn, id, isArchived)));
    });

router.post('/cards/:id/archive', archiveRoute(true));
router.post('/cards/:id/restore', archiveRoute(false));

module.exports = router;
