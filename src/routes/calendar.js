'use strict';

const express = require('express');
const { z } = require('zod');

const asyncRoute = require('../lib/asyncRoute');
const assertOwnership = require('../middleware/assertOwnership');
const calendarDaysRepo = require('../db/repositories/calendarDaysRepo');
const { notFound } = require('../lib/httpError');
const { toCalendarDay } = require('../lib/serializers');
const { parseId } = require('../lib/validation');
const { localToday, timeZoneOf } = require('../lib/localDate');
const { withTransaction } = require('../db/unitOfWork');

/**
 * The calendar's days (design section 5). Mounted at `/api/calendar` behind
 * `isAuth`, so `req.user.id` is the owner and every id the caller hands in is
 * checked against them before anything is touched.
 *
 * The calendar hangs off the user rather than off a project, so nothing is
 * addressed by a parent: days are appended to the owner's own strip.
 *
 * Days are dated. They stay ordered by position, which grows with date because
 * days are only appended, each dated the last date + 1 (or today, read once per
 * request in the caller's X-Time-Zone, when the strip is empty).
 *
 * Booking to-dos onto hours is gone; `items` stays in the payload, always empty,
 * for readers of the old shape.
 */

const router = express.Router();

// The endpoint takes no input — a new day is untitled and goes at the end.
// Parsing an empty shape drops anything else the caller sent rather than letting
// it through unexamined.
const createDaySchema = z.object({});

const readCalendar = async (conn, ownerId) => {
    const days = await calendarDaysRepo.listByOwner(conn, ownerId);

    return { days: days.map(toCalendarDay), items: [] };
};

// GET /api/calendar — the days, with `items` always []. Days that predate
// dating are dated here, so it writes.
router.get(
    '/',
    asyncRoute(async (req, res) => {
        const today = localToday(timeZoneOf(req));
        const calendar = await withTransaction(async (conn) => {
            await calendarDaysRepo.assignMissingDates(conn, req.user.id, today);

            return readCalendar(conn, req.user.id);
        });

        res.sendData(calendar);
    })
);

// POST /api/calendar/days — appends a day to the end of the owner's strip.
router.post(
    '/days',
    asyncRoute(async (req, res) => {
        createDaySchema.parse(req.body ?? {});

        const today = localToday(timeZoneOf(req));
        const day = await withTransaction((conn) =>
            calendarDaysRepo.create(conn, { ownerId: req.user.id, today })
        );

        res.sendData(toCalendarDay(day), 201);
    })
);

// POST /api/calendar/days/clear-past — drops the owner's days dated before
// today. Notes go with them through ON DELETE CASCADE. Registered
// before any /days/:id route.
router.post(
    '/days/clear-past',
    asyncRoute(async (req, res) => {
        createDaySchema.parse(req.body ?? {});

        const today = localToday(timeZoneOf(req));
        const calendar = await withTransaction(async (conn) => {
            await calendarDaysRepo.removeBefore(conn, req.user.id, today);

            return readCalendar(conn, req.user.id);
        });

        res.sendData(calendar);
    })
);

// DELETE /api/calendar/days/:id — the day goes and its notes with it, through
// the schema's ON DELETE CASCADE.
router.delete(
    '/days/:id',
    asyncRoute(async (req, res) => {
        const id = parseId(req.params.id);

        const deleted = await withTransaction(async (conn) => {
            await assertOwnership(conn, 'calendarDay', id, req.user.id);

            return calendarDaysRepo.remove(conn, id);
        });

        // Unreachable today: `assertOwnership` has already answered 404 for a
        // day that is not there, and nothing else can delete it inside this
        // transaction. Kept for the day someone moves that check outside.
        if (!deleted) throw notFound('Day');

        res.sendData({ id });
    })
);

module.exports = router;
