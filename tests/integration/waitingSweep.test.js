'use strict';

const waitingRepo = require('../../src/db/repositories/waitingRepo');
const todosRepo = require('../../src/db/repositories/todosRepo');
const gatesRepo = require('../../src/db/repositories/gatesRepo');
const { sweep } = require('../../src/lib/waitingSweep');
const { runOnce, startWaitingScheduler } = require('../../src/lib/waitingScheduler');
const { useTransaction, createTestUser } = require('../helpers/db');

const getConn = useTransaction();

const NOW = '2026-11-30T12:00:00.000Z';
const CARD = { title: 'Pick a venue', body: null, area: 'Events', link: null, weight: 'week' };
const GATE = { title: 'Plan', area: null, kind: 'plan', ahead: 'a', ifNothing: 'b', minWindowHours: 0 };
const ctx = { actor: 'bourne', now: '2026-11-29T00:00:00.000Z', timeZone: 'UTC' };

describe('waiting sweep', () => {
    let ownerId;
    let otherId;

    beforeEach(async () => {
        ownerId = await createTestUser(getConn());
        otherId = await createTestUser(getConn());
    });

    const trayLine = async (owner, externalId, createdAt) => {
        const { row } = await waitingRepo.upsertCard(getConn(), owner, externalId, CARD, 'bourne');
        const line = await waitingRepo.addTrayLine(getConn(), owner, row.id, 'done', `Done: ${externalId}`, null);
        await getConn().execute('UPDATE waiting_tray_lines SET created_at = ? WHERE id = ?', [createdAt, line.id]);
    };

    const gate = async (owner, externalId, closesAt) => {
        await gatesRepo.openGate(getConn(), owner, externalId, { ...GATE, closesAt }, ctx);
    };

    const kinds = async (owner = ownerId) =>
        (await gatesRepo.eventsSince(getConn(), owner, 0)).events.map((event) => event.kind);

    describe('trays', () => {
        it('auto-sends a tray whose newest line is 30 minutes old and leaves a younger one', async () => {
            await trayLine(ownerId, 'old', '2026-11-30 11:30:00.000');
            await trayLine(otherId, 'young', '2026-11-30 11:30:00.001');

            await sweep(getConn(), null, NOW);

            expect(await waitingRepo.listTray(getConn(), ownerId)).toEqual([]);
            expect(await waitingRepo.listTray(getConn(), otherId)).toHaveLength(1);
            const [batch] = await getConn().execute('SELECT sent_by FROM waiting_batches WHERE owner_id = ?', [ownerId]);
            expect(batch).toEqual([{ sent_by: 'auto' }]);
        });

        it('sweeps only the given owner when ownerId is set', async () => {
            await trayLine(ownerId, 'a', '2026-11-30 11:00:00.000');
            await trayLine(otherId, 'b', '2026-11-30 11:00:00.000');

            await sweep(getConn(), ownerId, NOW);

            expect(await waitingRepo.listTray(getConn(), ownerId)).toEqual([]);
            expect(await waitingRepo.listTray(getConn(), otherId)).toHaveLength(1);
        });
    });

    describe('track', () => {
        const mirror = async (owner, title, dueDate) => {
            const card = await waitingRepo.createJustinCard(getConn(), owner, { title, dueDate, timeZone: 'UTC' });
            return card;
        };

        it('deletes mirror cards past their deadline for every owner and leaves other justin cards alone', async () => {
            const ids = {};
            for (const owner of [ownerId, otherId]) {
                const [proj] = await getConn().execute('INSERT INTO projects (owner_id, title) VALUES (?, ?)', [owner, 'P']);
                const todo = await todosRepo.create(getConn(), { projectId: proj.insertId, text: 'T', sequenceId: null });
                const card = await mirror(owner, 'expired', '2026-11-29');
                await getConn().execute('UPDATE waiting_cards SET source_todo_id = ? WHERE id = ?', [todo.id, card.id]);
                ids[owner] = card.external_id;
            }
            const plain = await mirror(ownerId, 'plain', '2026-11-29');

            await sweep(getConn(), null, NOW);

            expect(await waitingRepo.findCard(getConn(), ownerId, ids[ownerId])).toBeNull();
            expect(await waitingRepo.findCard(getConn(), otherId, ids[otherId])).toBeNull();
            expect(await waitingRepo.findCard(getConn(), ownerId, plain.external_id)).not.toBeNull();
        });
    });

    describe('gates', () => {
        it('warns once inside 2 hours of close and assumes past close; a second sweep changes nothing', async () => {
            await gate(ownerId, 'soon', '2026-11-30T13:30:00.000Z');
            await gate(ownerId, 'far', '2026-11-30T15:00:00.000Z');
            await gate(ownerId, 'past', '2026-11-30T11:00:00.000Z');

            await sweep(getConn(), ownerId, NOW);
            const afterFirst = await kinds();
            await sweep(getConn(), ownerId, NOW);

            expect(afterFirst.filter((kind) => kind === 'warning')).toHaveLength(1);
            expect(afterFirst.filter((kind) => kind === 'assumed')).toHaveLength(1);
            expect(await kinds()).toEqual(afterFirst);
            expect((await gatesRepo.findGate(getConn(), ownerId, 'past')).outcome).toBe('assumed');
        });

        it('neither warns nor assumes a held gate past close', async () => {
            await gate(ownerId, 'held', '2026-11-30T11:00:00.000Z');
            await gatesRepo.press(getConn(), ownerId, 'held', { choice: 'hold', actor: 'justin', now: ctx.now });

            await sweep(getConn(), ownerId, NOW);

            const row = await gatesRepo.findGate(getConn(), ownerId, 'held');
            expect(row).toMatchObject({ status: 'open', outcome: 'held', warned_at: null });
            expect(await kinds()).not.toContain('assumed');
            expect(await kinds()).not.toContain('warning');
        });
    });

    describe('scheduler', () => {
        it('runOnce sweeps every owner', async () => {
            await trayLine(ownerId, 'a', '2026-11-30 11:00:00.000');
            await trayLine(otherId, 'b', '2026-11-30 11:00:00.000');

            await runOnce({ now: NOW });

            expect(await waitingRepo.listTray(getConn(), ownerId)).toEqual([]);
            expect(await waitingRepo.listTray(getConn(), otherId)).toEqual([]);
        });

        it('startWaitingScheduler returns a stop function and an unref-ed timer', () => {
            const timer = { unref: jest.fn() };
            const setSpy = jest.spyOn(global, 'setInterval').mockReturnValue(timer);
            const clearSpy = jest.spyOn(global, 'clearInterval').mockImplementation(() => {});

            const stop = startWaitingScheduler({ intervalMs: 5 });
            stop();

            expect(setSpy).toHaveBeenCalledWith(expect.any(Function), 5);
            expect(timer.unref).toHaveBeenCalledTimes(1);
            expect(clearSpy).toHaveBeenCalledWith(timer);
            setSpy.mockRestore();
            clearSpy.mockRestore();
        });
    });
});
