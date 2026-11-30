'use strict';

const repo = require('../../src/db/repositories/gatesRepo');
const { useTransaction, createTestUser } = require('../helpers/db');

const getConn = useTransaction();

const ISO_Z = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
// Sunday-free: 2026-11-30 is a Monday, 12:00 UTC is 04:00 in Los Angeles.
const NOW = '2026-11-30T12:00:00.000Z';
const CLOSES = '2026-12-01T05:00:00.000Z'; // 21:00 PST on Monday
const GATE = { title: 'Plan the launch', area: 'Work', kind: 'plan', ahead: 'a', ifNothing: 'b', minWindowHours: 0 };
const ctx = { actor: 'bourne', now: NOW, timeZone: 'America/Los_Angeles' };

describe('gatesRepo', () => {
    let ownerId;
    let otherId;

    beforeEach(async () => {
        ownerId = await createTestUser(getConn());
        otherId = await createTestUser(getConn());
    });

    const open = async (externalId, fields = {}, owner = ownerId, context = ctx) =>
        (await repo.openGate(getConn(), owner, externalId, { ...GATE, ...fields }, context)).row;

    const kinds = async (owner = ownerId) =>
        (await repo.eventsSince(getConn(), owner, 0)).events.map((event) => event.kind);

    describe('openGate', () => {
        it('stores the computed close time and logs opened for a new id', async () => {
            const { row, created } = await repo.openGate(getConn(), ownerId, 'g1', GATE, ctx);

            expect(created).toBe(true);
            expect(row).toMatchObject({
                external_id: 'g1', title: 'Plan the launch', status: 'open', outcome: null,
                opened_at: NOW, closes_at: CLOSES, if_nothing: 'b', min_window_hours: 0, updated_by: 'bourne',
            });
            expect(row.created_at).toMatch(ISO_Z);
            expect(await kinds()).toEqual(['opened']);
        });

        it('honours the minimum window when computing the close time', async () => {
            const row = await open('g1', { minWindowHours: 30 });

            expect(row.closes_at).toBe('2026-12-02T05:00:00.000Z');
        });

        it('uses the given closesAt over the computed one', async () => {
            const row = await open('g1', { closesAt: '2026-12-05T01:02:03.000Z' });

            expect(row.closes_at).toBe('2026-12-05T01:02:03.000Z');
        });

        it('keeps opened_at, closes_at and outcome on a resend and logs edited', async () => {
            await open('g1');
            await repo.press(getConn(), ownerId, 'g1', { choice: 'hold', actor: 'justin', now: NOW });
            const later = { ...ctx, actor: 'justin', now: '2026-12-03T12:00:00.000Z' };
            const { row, created } = await repo.openGate(
                getConn(), ownerId, 'g1', { ...GATE, title: 'Renamed', closesAt: '2027-01-01T00:00:00.000Z' }, later
            );

            expect(created).toBe(false);
            expect(row).toMatchObject({ title: 'Renamed', opened_at: NOW, closes_at: CLOSES, outcome: 'held', updated_by: 'justin' });
            expect(await kinds()).toEqual(['opened', 'held', 'edited']);
        });

        it('keeps the same external id separate per owner', async () => {
            const mine = await open('g1');
            const theirs = await open('g1', { title: 'Theirs' }, otherId);

            expect(theirs.id).not.toBe(mine.id);
            expect((await repo.findGate(getConn(), ownerId, 'g1')).title).toBe('Plan the launch');
        });
    });

    describe('findGate and listOpenGates', () => {
        it('returns null for another owner and lists open gates by close time', async () => {
            await open('late', { closesAt: '2026-12-09T00:00:00.000Z' });
            await open('soon', { closesAt: '2026-12-02T00:00:00.000Z' });
            await open('done', { closesAt: '2026-12-01T00:00:00.000Z' });
            await open('theirs', {}, otherId);
            await repo.closeGate(getConn(), ownerId, 'done', { actor: 'justin', now: NOW });

            expect(await repo.findGate(getConn(), otherId, 'soon')).toBeNull();
            const list = await repo.listOpenGates(getConn(), ownerId);
            expect(list.map((gate) => gate.external_id)).toEqual(['soon', 'late']);
        });
    });

    describe('press', () => {
        it.each([
            ['green', 'green', undefined],
            ['reject', 'rejected', 'too risky'],
        ])('%s sets the outcome, closes the gate and logs %s', async (choice, kind, reason) => {
            await open('g1');
            const row = await repo.press(getConn(), ownerId, 'g1', { choice, reason, actor: 'justin', now: '2026-11-30T13:00:00.000Z' });

            expect(row).toMatchObject({
                status: 'closed', outcome: kind === 'green' ? 'green' : 'rejected',
                reason: reason ?? null, outcome_at: '2026-11-30T13:00:00.000Z',
            });
            const events = (await repo.eventsSince(getConn(), ownerId, 0)).events;
            expect(events[1]).toMatchObject({ kind, reason: reason ?? null, actor: 'justin', gate_external_id: 'g1' });
        });

        it('hold sets outcome held, keeps the gate open and logs held', async () => {
            await open('g1');
            const row = await repo.press(getConn(), ownerId, 'g1', { choice: 'hold', reason: 'wait', actor: 'justin', now: NOW });

            expect(row).toMatchObject({ status: 'open', outcome: 'held', reason: 'wait' });
            expect(await kinds()).toEqual(['opened', 'held']);
        });

        it('returns null and logs nothing for another owner', async () => {
            await open('g1', {}, otherId);

            expect(await repo.press(getConn(), ownerId, 'g1', { choice: 'green', actor: 'justin', now: NOW })).toBeNull();
            expect((await repo.findGate(getConn(), otherId, 'g1')).status).toBe('open');
            expect(await kinds(otherId)).toEqual(['opened']);
        });
    });

    describe('closeGate and editGate', () => {
        it('closeGate closes and logs closed, leaving the outcome alone', async () => {
            await open('g1');
            const row = await repo.closeGate(getConn(), ownerId, 'g1', { actor: 'justin', now: NOW });

            expect(row).toMatchObject({ status: 'closed', outcome: null });
            expect(await kinds()).toEqual(['opened', 'closed']);
        });

        it('editGate updates only the given fields and logs edited', async () => {
            await open('g1');
            const row = await repo.editGate(getConn(), ownerId, 'g1', { ahead: 'new ahead', closesAt: '2026-12-09T00:00:00.000Z' }, { actor: 'justin', now: NOW });

            expect(row).toMatchObject({ title: 'Plan the launch', ahead: 'new ahead', if_nothing: 'b', closes_at: '2026-12-09T00:00:00.000Z', updated_by: 'justin' });
            expect(await kinds()).toEqual(['opened', 'edited']);
        });

        it('return null and log nothing for another owner', async () => {
            await open('g1', {}, otherId);

            expect(await repo.closeGate(getConn(), ownerId, 'g1', { actor: 'justin', now: NOW })).toBeNull();
            expect(await repo.editGate(getConn(), ownerId, 'g1', { title: 'x' }, { actor: 'justin', now: NOW })).toBeNull();
            expect(await kinds(otherId)).toEqual(['opened']);
        });
    });

    describe('addEvent', () => {
        it('stores a reason and actor, and refuses another owner gate', async () => {
            const gate = await open('g1');

            expect(await repo.addEvent(getConn(), otherId, gate.id, 'edited', { actor: 'justin' })).toBeNull();
            expect(await repo.addEvent(getConn(), ownerId, gate.id, 'edited', { reason: 'why', actor: 'justin' })).toEqual(expect.any(Number));
            const events = (await repo.eventsSince(getConn(), ownerId, 0)).events;
            expect(events[1]).toMatchObject({ kind: 'edited', reason: 'why', actor: 'justin' });
            expect(events[1].created_at).toMatch(ISO_Z);
        });
    });

    describe('eventsSince', () => {
        it('returns newer events oldest first with the highest id as cursor', async () => {
            await open('g1');
            await open('g2');
            const all = (await repo.eventsSince(getConn(), ownerId, 0)).events;
            const result = await repo.eventsSince(getConn(), ownerId, all[0].id);

            expect(result.events.map((event) => event.gate_external_id)).toEqual(['g2']);
            expect(result.cursor).toBe(all[1].id);
        });

        it('keeps sinceId as the cursor when nothing is new, and hides other owners', async () => {
            await open('g1', {}, otherId);

            expect(await repo.eventsSince(getConn(), ownerId, 7)).toEqual({ events: [], cursor: 7 });
        });
    });

    describe('claimWarnings', () => {
        const warnNow = '2026-12-01T03:30:00.000Z'; // 1.5 hours before CLOSES

        it('warns open unheld gates within two hours of close, once', async () => {
            await open('near');
            await open('far', { closesAt: '2026-12-20T00:00:00.000Z' });
            await open('past', { closesAt: '2026-12-01T01:00:00.000Z' });
            await open('held');
            await repo.press(getConn(), ownerId, 'held', { choice: 'hold', actor: 'justin', now: NOW });
            await open('theirs', {}, otherId);

            const first = await repo.claimWarnings(getConn(), ownerId, warnNow);
            const second = await repo.claimWarnings(getConn(), ownerId, warnNow);

            expect(first.map((gate) => gate.external_id)).toEqual(['near']);
            expect(first[0].warned_at).toBe(warnNow);
            expect(second).toEqual([]);
            const warnings = (await repo.eventsSince(getConn(), ownerId, 0)).events.filter((event) => event.kind === 'warning');
            expect(warnings).toHaveLength(1);
            expect(warnings[0]).toMatchObject({ actor: 'server', gate_external_id: 'near' });
            expect((await repo.findGate(getConn(), otherId, 'theirs')).warned_at).toBeNull();
        });

        it('with a null owner sweeps every owner', async () => {
            await open('a');
            await open('b', {}, otherId);

            const claimed = await repo.claimWarnings(getConn(), null, warnNow);

            expect(claimed.filter((gate) => [ownerId, otherId].includes(gate.owner_id))).toHaveLength(2);
        });
    });

    describe('claimAssumed', () => {
        const afterClose = '2026-12-01T06:00:00.000Z';

        it('closes open unheld gates past close as assumed at closes_at, once', async () => {
            await open('late');
            await open('upcoming', { closesAt: '2026-12-20T00:00:00.000Z' });
            await open('held');
            await repo.press(getConn(), ownerId, 'held', { choice: 'hold', actor: 'justin', now: NOW });
            await open('theirs', {}, otherId);

            const first = await repo.claimAssumed(getConn(), ownerId, afterClose);
            const second = await repo.claimAssumed(getConn(), ownerId, afterClose);

            expect(first.map((gate) => gate.external_id)).toEqual(['late']);
            expect(first[0]).toMatchObject({ status: 'closed', outcome: 'assumed', outcome_at: CLOSES });
            expect(second).toEqual([]);
            expect((await repo.findGate(getConn(), ownerId, 'upcoming')).status).toBe('open');
            expect((await repo.findGate(getConn(), otherId, 'theirs')).status).toBe('open');
            const assumed = (await repo.eventsSince(getConn(), ownerId, 0)).events.filter((event) => event.kind === 'assumed');
            expect(assumed).toHaveLength(1);
            expect(assumed[0]).toMatchObject({ actor: 'server', gate_external_id: 'late' });
        });

        it('with a null owner sweeps every owner', async () => {
            await open('a');
            await open('b', {}, otherId);

            const claimed = await repo.claimAssumed(getConn(), null, afterClose);

            expect(claimed.filter((gate) => [ownerId, otherId].includes(gate.owner_id))).toHaveLength(2);
        });
    });
});
