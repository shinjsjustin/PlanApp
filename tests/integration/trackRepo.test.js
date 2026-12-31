'use strict';

const repo = require('../../src/db/repositories/trackRepo');
const waitingRepo = require('../../src/db/repositories/waitingRepo');
const { useTransaction, createTestUser } = require('../helpers/db');

const getConn = useTransaction();

describe('trackRepo', () => {
    let ownerId;
    let otherId;

    beforeEach(async () => {
        ownerId = await createTestUser(getConn());
        otherId = await createTestUser(getConn());
    });

    const q = async (sql, params) => (await getConn().execute(sql, params))[0];

    const makeProject = async (owner, title, color = null) => {
        const { insertId: projectId } = await q('INSERT INTO projects (owner_id, title, color) VALUES (?, ?, ?)', [
            owner,
            title,
            color,
        ]);
        const { insertId: layerId } = await q('INSERT INTO layers (project_id, position) VALUES (?, 0)', [projectId]);
        const seq = async (seqTitle, position, isFrontier = null) =>
            (
                await q(
                    'INSERT INTO sequences (project_id, layer_id, title, position, is_frontier) VALUES (?, ?, ?, ?, ?)',
                    [projectId, layerId, seqTitle, position, isFrontier]
                )
            ).insertId;
        return { projectId, frontierId: await seq('Frontier', 0, 1), otherSeqId: await seq('Other', 1) };
    };

    const makeTodo = async (project, sequenceId, text, extra = {}) =>
        (
            await q(
                'INSERT INTO todos (project_id, sequence_id, text, position, status, frontier_position) VALUES (?, ?, ?, ?, ?, ?)',
                [
                    project.projectId,
                    sequenceId,
                    text,
                    extra.position ?? 0,
                    extra.status ?? 'incomplete',
                    extra.frontierPosition ?? null,
                ]
            )
        ).insertId;

    const track = (owner, todoId, deadline = '2026-12-20', timeZone = 'America/Los_Angeles') =>
        repo.createMirror(getConn(), owner, { todoId, title: 'mirror', deadline, timeZone });

    describe('listTray', () => {
        it('lists open own and linked Frontier to-dos of every project with project data, ordered', async () => {
            const b = await makeProject(ownerId, 'Barn', '#112233');
            const a = await makeProject(ownerId, 'Attic');
            const own2 = await makeTodo(a, a.frontierId, 'own second', { position: 2 });
            const own1 = await makeTodo(a, a.frontierId, 'own first', { position: 1 });
            const linked = await makeTodo(a, a.otherSeqId, 'linked', { frontierPosition: 1 });
            const barn = await makeTodo(b, b.frontierId, 'barn one');
            await makeTodo(a, a.otherSeqId, 'not frontier');
            await makeTodo(a, a.frontierId, 'done', { status: 'complete', position: 3 });
            await makeTodo(a, a.otherSeqId, 'done linked', { status: 'complete', frontierPosition: 2 });

            const rows = await repo.listTray(getConn(), ownerId);

            expect(rows.map((r) => [r.todo_id, r.text, r.project_id, r.project_title, r.project_color])).toEqual([
                [own1, 'own first', a.projectId, 'Attic', null],
                [own2, 'own second', a.projectId, 'Attic', null],
                [linked, 'linked', a.projectId, 'Attic', null],
                [barn, 'barn one', b.projectId, 'Barn', '#112233'],
            ]);
        });

        it('lists a linked Frontier to-do that has no sequence, after the own ones', async () => {
            const p = await makeProject(ownerId, 'P');
            const own = await makeTodo(p, p.frontierId, 'own', { position: 1 });
            const loose = await makeTodo(p, null, 'loose linked', { frontierPosition: 1 });
            await makeTodo(p, null, 'loose unlinked');

            const rows = await repo.listTray(getConn(), ownerId);

            expect(rows.map((r) => [r.todo_id, r.text])).toEqual([
                [own, 'own'],
                [loose, 'loose linked'],
            ]);
        });

        it('drops a to-do with a live mirror, keeps one whose mirror is done, and hides other owners', async () => {
            const p = await makeProject(ownerId, 'P');
            const q2 = await makeProject(otherId, 'Q');
            const tracked = await makeTodo(p, p.frontierId, 'tracked', { position: 1 });
            const closed = await makeTodo(p, p.frontierId, 'closed', { position: 2 });
            await makeTodo(q2, q2.frontierId, 'theirs');
            await track(ownerId, tracked);
            const mirror = await track(ownerId, closed);
            await waitingRepo.closeCard(getConn(), ownerId, mirror.external_id);

            const rows = await repo.listTray(getConn(), ownerId);

            expect(rows.map((r) => r.text)).toEqual(['closed']);
        });
    });

    describe('createMirror and finders', () => {
        it('files a justin card linked to the to-do with deadline, zone and tracked_at', async () => {
            const p = await makeProject(ownerId, 'P');
            const todoId = await makeTodo(p, p.frontierId, 'x');

            const card = await track(ownerId, todoId, '2026-12-20', 'Asia/Seoul');

            expect(card).toMatchObject({
                title: 'mirror',
                card_owner: 'justin',
                status: 'open',
                due_date: '2026-12-20',
                time_zone: 'Asia/Seoul',
            });
            const [row] = await q('SELECT source_todo_id, tracked_at FROM waiting_cards WHERE external_id = ?', [
                card.external_id,
            ]);
            expect(row.source_todo_id).toBe(todoId);
            expect(row.tracked_at).not.toBeNull();
            expect(await repo.findMirror(getConn(), ownerId, card.external_id)).toMatchObject({ id: card.id });
            expect(await repo.findMirror(getConn(), otherId, card.external_id)).toBeNull();
            expect(await repo.findOpenMirrorByTodo(getConn(), ownerId, todoId)).toMatchObject({ id: card.id });
        });

        it('findMirror ignores a card that mirrors no to-do, and findOpenMirrorByTodo ignores a done mirror', async () => {
            const p = await makeProject(ownerId, 'P');
            const todoId = await makeTodo(p, p.frontierId, 'x');
            const plain = await waitingRepo.createJustinCard(getConn(), ownerId, { title: 'plain' });
            const mirror = await track(ownerId, todoId);
            await waitingRepo.closeCard(getConn(), ownerId, mirror.external_id);

            expect(await repo.findMirror(getConn(), ownerId, plain.external_id)).toBeNull();
            expect(await repo.findOpenMirrorByTodo(getConn(), ownerId, todoId)).toBeNull();
        });
    });

    describe('listTracked', () => {
        it('gives each live mirror with to-do, project, tracked_at and due_date, not done or plain cards', async () => {
            const p = await makeProject(ownerId, 'Barn', '#112233');
            const keep = await makeTodo(p, p.frontierId, 'keep', { position: 1 });
            const gone = await makeTodo(p, p.frontierId, 'gone', { position: 2 });
            const mine = await track(ownerId, keep, '2026-12-21');
            const done = await track(ownerId, gone);
            await waitingRepo.closeCard(getConn(), ownerId, done.external_id);
            await waitingRepo.createJustinCard(getConn(), ownerId, { title: 'plain' });

            const rows = await repo.listTracked(getConn(), ownerId);

            expect(rows).toHaveLength(1);
            expect(rows[0]).toMatchObject({
                external_id: mine.external_id,
                todo_id: keep,
                text: 'keep',
                project_id: p.projectId,
                project_title: 'Barn',
                project_color: '#112233',
                due_date: '2026-12-21',
            });
            expect(rows[0].tracked_at).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
            expect(await repo.listTracked(getConn(), otherId)).toEqual([]);
        });
    });

    describe('closeMirrorsOfTodo', () => {
        it('closes live mirrors of that to-do only', async () => {
            const p = await makeProject(ownerId, 'P');
            const a = await makeTodo(p, p.frontierId, 'a', { position: 1 });
            const b = await makeTodo(p, p.frontierId, 'b', { position: 2 });
            const mirrorA = await track(ownerId, a);
            const mirrorB = await track(ownerId, b);

            await repo.closeMirrorsOfTodo(getConn(), a);

            expect((await waitingRepo.findCard(getConn(), ownerId, mirrorA.external_id)).status).toBe('done');
            expect((await waitingRepo.findCard(getConn(), ownerId, mirrorB.external_id)).status).toBe('open');
        });
    });

    describe('popExpired', () => {
        // 2026-12-11T03:00Z is Dec 10 in Los Angeles and Dec 11 in Seoul.
        const NOW = new Date('2026-12-11T03:00:00.000Z');

        const ids = async (owner) => (await repo.listTracked(getConn(), owner)).map((r) => r.text);

        it('deletes only mirrors past their deadline in the card zone', async () => {
            const p = await makeProject(ownerId, 'P');
            const t = async (text, position) => makeTodo(p, p.frontierId, text, { position });
            await track(ownerId, await t('la-past', 1), '2026-12-09');
            await track(ownerId, await t('la-today', 2), '2026-12-10');
            await track(ownerId, await t('seoul-past', 3), '2026-12-10', 'Asia/Seoul');
            await track(ownerId, await t('seoul-today', 4), '2026-12-11', 'Asia/Seoul');
            const doneMirror = await track(ownerId, await t('done-past', 5), '2026-12-01');
            await waitingRepo.closeCard(getConn(), ownerId, doneMirror.external_id);
            const plain = await waitingRepo.createJustinCard(getConn(), ownerId, {
                title: 'plain',
                dueDate: '2026-01-01',
            });
            const noZone = await track(ownerId, await t('no-zone-past', 6), '2026-12-09', null);

            const removed = await repo.popExpired(getConn(), ownerId, NOW);

            expect(removed).toBe(3);
            expect(await ids(ownerId)).toEqual(['la-today', 'seoul-today']);
            expect(await waitingRepo.findCard(getConn(), ownerId, plain.external_id)).not.toBeNull();
            expect(await waitingRepo.findCard(getConn(), ownerId, doneMirror.external_id)).not.toBeNull();
            expect(await waitingRepo.findCard(getConn(), ownerId, noZone.external_id)).toBeNull();
        });

        it('with an owner touches only that owner, with null every owner', async () => {
            const p = await makeProject(ownerId, 'P');
            const q2 = await makeProject(otherId, 'Q');
            await track(ownerId, await makeTodo(p, p.frontierId, 'mine'), '2026-12-01');
            await track(otherId, await makeTodo(q2, q2.frontierId, 'theirs'), '2026-12-01');

            await repo.popExpired(getConn(), ownerId, NOW);
            expect(await ids(ownerId)).toEqual([]);
            expect(await ids(otherId)).toEqual(['theirs']);

            await repo.popExpired(getConn(), null, NOW);
            expect(await ids(otherId)).toEqual([]);
        });

        it('deletes an open mirror, and closes a tray or sent one keeping its lines', async () => {
            const p = await makeProject(ownerId, 'P');
            const mirror = async (text, position) =>
                track(ownerId, await makeTodo(p, p.frontierId, text, { position }), '2026-12-01');
            const open = await mirror('open', 1);
            const tray = await mirror('tray', 2);
            const sent = await mirror('sent', 3);
            await waitingRepo.addTrayLine(getConn(), ownerId, sent.id, 'reply', 'sent line', 'a');
            await waitingRepo.sendTray(getConn(), ownerId, 'justin', NOW.toISOString());
            await waitingRepo.addTrayLine(getConn(), ownerId, tray.id, 'reply', 'tray line', 'b');

            const settled = await repo.popExpired(getConn(), ownerId, NOW);

            expect(settled).toBe(3);
            expect(await waitingRepo.findCard(getConn(), ownerId, open.external_id)).toBeNull();
            const closed = await q(
                'SELECT status, closed_at IS NOT NULL AS has_closed_at FROM waiting_cards WHERE id IN (?, ?)',
                [tray.id, sent.id]
            );
            expect(closed).toEqual([
                { status: 'done', has_closed_at: 1 },
                { status: 'done', has_closed_at: 1 },
            ]);
            expect((await waitingRepo.listTray(getConn(), ownerId)).map((l) => l.line)).toEqual(['tray line']);
            expect((await waitingRepo.findLastBatch(getConn(), ownerId)).lines.map((l) => l.line)).toEqual(['sent line']);
        });
    });
});
