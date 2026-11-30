'use strict';

const express = require('express');

const asyncRoute = require('../lib/asyncRoute');
const assertOwnership = require('../middleware/assertOwnership');
const repo = require('../db/repositories/projectOverviewRepo');
const sequencesRepo = require('../db/repositories/sequencesRepo');
const { notFound } = require('../lib/httpError');
const { localToday, timeZoneOf } = require('../lib/localDate');
const {
    purposeSchema,
    blockerCreateSchema,
    blockerPatchSchema,
    noteSchema,
    changePostSchema,
    changesQuerySchema,
    actorOf,
    newestFrontier,
    toBlocker,
    toNote,
    toChange,
} = require('../lib/projectOverview');
const { parseId } = require('../lib/validation');
const { withTransaction } = require('../db/unitOfWork');

/**
 * Project overview for Justin's page and Bourne (same JWT). Mounted under
 * `/api/projects/:id`; `X-Actor` says who wrote, defaulting to justin. Input and
 * actor are validated before the transaction opens, so a bad request writes nothing.
 */

const OVERVIEW_CHANGES = 20;
const APP_SOURCE = 'planapp';

const router = express.Router({ mergeParams: true });

const firstLine = (text) => text.split('\n')[0];

const logChange = (conn, projectId, kind, text, actor) =>
    repo.addChange(conn, projectId, { kind, text, actor, source: APP_SOURCE });

// Runs `work` in a transaction on a project the caller owns.
const inProject = (req, work) => {
    const projectId = parseId(req.params.id);

    return withTransaction(async (conn) => {
        await assertOwnership(conn, 'project', projectId, req.user.id);
        return work(conn, projectId);
    });
};

// GET /overview
router.get(
    '/overview',
    asyncRoute(async (req, res) => {
        const today = localToday(timeZoneOf(req));

        const data = await inProject(req, async (conn, projectId) => {
            const { purpose, updatedAt } = await repo.getPurpose(conn, projectId);
            const note = await repo.latestNote(conn, projectId);

            return {
                purpose,
                purposeUpdatedAt: updatedAt,
                blockers: (await repo.listOpenBlockers(conn, projectId)).map(toBlocker),
                frontierSequenceId: newestFrontier(await sequencesRepo.listByProject(conn, projectId), today),
                latestNote: note && toNote(note),
                changes: (await repo.listChanges(conn, projectId, OVERVIEW_CHANGES)).map(toChange),
            };
        });

        res.sendData(data);
    })
);

// PUT /purpose
router.put(
    '/purpose',
    asyncRoute(async (req, res) => {
        const { purpose } = purposeSchema.parse(req.body ?? {});
        const actor = actorOf(req);

        const saved = await inProject(req, (conn, projectId) => repo.setPurpose(conn, projectId, purpose, actor));

        res.sendData(saved);
    })
);

// POST /blockers
router.post(
    '/blockers',
    asyncRoute(async (req, res) => {
        const body = blockerCreateSchema.parse(req.body ?? {});
        const actor = actorOf(req);

        const blocker = await inProject(req, async (conn, projectId) => {
            const created = await repo.createBlocker(conn, projectId, body, actor);
            await logChange(conn, projectId, 'blocker_added', created.title, actor);
            return created;
        });

        res.sendData(toBlocker(blocker), 201);
    })
);

// PATCH /blockers/:blockerId
router.patch(
    '/blockers/:blockerId',
    asyncRoute(async (req, res) => {
        const blockerId = parseId(req.params.blockerId);
        const patch = blockerPatchSchema.parse(req.body ?? {});

        const blocker = await inProject(req, (conn, projectId) => repo.updateBlocker(conn, projectId, blockerId, patch));
        if (!blocker) throw notFound('Blocker');

        res.sendData(toBlocker(blocker));
    })
);

// POST /blockers/:blockerId/clear
router.post(
    '/blockers/:blockerId/clear',
    asyncRoute(async (req, res) => {
        const blockerId = parseId(req.params.blockerId);
        const actor = actorOf(req);

        const blocker = await inProject(req, async (conn, projectId) => {
            const cleared = await repo.clearBlocker(conn, projectId, blockerId, actor);
            if (cleared) await logChange(conn, projectId, 'blocker_cleared', cleared.title, actor);
            return cleared;
        });
        if (!blocker) throw notFound('Blocker');

        res.sendData(toBlocker(blocker));
    })
);

// GET /notes
router.get(
    '/notes',
    asyncRoute(async (req, res) => {
        const notes = await inProject(req, (conn, projectId) => repo.listNotes(conn, projectId));

        res.sendData(notes.map(toNote));
    })
);

// POST /notes
router.post(
    '/notes',
    asyncRoute(async (req, res) => {
        const { text } = noteSchema.parse(req.body ?? {});
        const actor = actorOf(req);

        const note = await inProject(req, async (conn, projectId) => {
            const created = await repo.createNote(conn, projectId, text, actor);
            await logChange(conn, projectId, 'note_saved', firstLine(created.text), actor);
            return created;
        });

        res.sendData(toNote(note), 201);
    })
);

// PATCH /notes/:noteId
router.patch(
    '/notes/:noteId',
    asyncRoute(async (req, res) => {
        const noteId = parseId(req.params.noteId);
        const { text } = noteSchema.parse(req.body ?? {});
        const actor = actorOf(req);

        const note = await inProject(req, async (conn, projectId) => {
            const updated = await repo.updateNote(conn, projectId, noteId, text, actor);
            if (updated) await logChange(conn, projectId, 'note_saved', firstLine(updated.text), actor);
            return updated;
        });
        if (!note) throw notFound('Note');

        res.sendData(toNote(note));
    })
);

// DELETE /notes/:noteId
router.delete(
    '/notes/:noteId',
    asyncRoute(async (req, res) => {
        const noteId = parseId(req.params.noteId);

        const removed = await inProject(req, (conn, projectId) => repo.deleteNote(conn, projectId, noteId));
        if (!removed) throw notFound('Note');

        res.sendData({ id: noteId });
    })
);

// GET /changes?limit=
router.get(
    '/changes',
    asyncRoute(async (req, res) => {
        const { limit } = changesQuerySchema.parse(req.query);

        const changes = await inProject(req, (conn, projectId) => repo.listChanges(conn, projectId, limit));

        res.sendData(changes.map(toChange));
    })
);

// POST /changes
router.post(
    '/changes',
    asyncRoute(async (req, res) => {
        const { text, source } = changePostSchema.parse(req.body ?? {});
        const actor = actorOf(req);

        const change = await inProject(req, (conn, projectId) =>
            repo.addChange(conn, projectId, { kind: 'posted', text, actor, source })
        );

        res.sendData(toChange(change), 201);
    })
);

module.exports = router;
