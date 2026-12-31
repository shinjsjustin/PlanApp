'use strict';

const repo = require('../../src/db/repositories/waitingRepo');
const tagsRepo = require('../../src/db/repositories/reminderTagsRepo');
const cardTagsRepo = require('../../src/db/repositories/waitingCardTagsRepo');
const { useTransaction, createTestUser } = require('../helpers/db');

const getConn = useTransaction();

const ISO_Z = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const NOW = '2026-11-29T12:00:00.000Z';
const CARD = { title: 'Pick a venue', body: null, area: 'Events', link: null, weight: 'week' };

describe('waitingRepo', () => {
    let ownerId;
    let otherId;

    beforeEach(async () => {
        ownerId = await createTestUser(getConn());
        otherId = await createTestUser(getConn());
    });

    const makeCard = async (externalId, owner = ownerId, fields = {}) =>
        (await repo.upsertCard(getConn(), owner, externalId, { ...CARD, ...fields }, 'bourne')).row;

    const setLineTime = (lineId, value) =>
        getConn().execute('UPDATE waiting_tray_lines SET created_at = ? WHERE id = ?', [value, lineId]);

    describe('zone', () => {
        it('returns null with no row, then the stored zone per owner', async () => {
            expect(await repo.getZone(getConn(), ownerId)).toBeNull();
            await repo.setZone(getConn(), ownerId, 'America/Chicago');
            await repo.setZone(getConn(), ownerId, 'Asia/Seoul');
            expect(await repo.getZone(getConn(), ownerId)).toBe('Asia/Seoul');
            expect(await repo.getZone(getConn(), otherId)).toBeNull();
        });
    });

    describe('cards', () => {
        it('creates, then updates by external id and reports created', async () => {
            const first = await repo.upsertCard(getConn(), ownerId, 'c1', CARD, 'bourne');
            const second = await repo.upsertCard(getConn(), ownerId, 'c1', { ...CARD, title: 'Renamed' }, 'justin');

            expect(first.created).toBe(true);
            expect(first.row).toMatchObject({ external_id: 'c1', title: 'Pick a venue', status: 'open', updated_by: 'bourne' });
            expect(first.row.created_at).toMatch(ISO_Z);
            expect(second.created).toBe(false);
            expect(second.row).toMatchObject({ id: first.row.id, title: 'Renamed', updated_by: 'justin' });
        });

        it('keeps the same external id separate per owner', async () => {
            await makeCard('c1');
            const other = await repo.upsertCard(getConn(), otherId, 'c1', CARD, 'bourne');

            expect(other.created).toBe(true);
            expect(await repo.findCard(getConn(), ownerId, 'nope')).toBeNull();
        });

        it('hides cards in the tray, sent, or snoozed until after now', async () => {
            const open = await makeCard('open');
            await makeCard('snoozed');
            await makeCard('expired');
            const tray = await makeCard('tray');
            const sent = await makeCard('sent');
            await makeCard('theirs', otherId);
            await repo.snoozeCard(getConn(), ownerId, 'snoozed', '2026-11-30T00:00:00.000Z', 'justin');
            await repo.snoozeCard(getConn(), ownerId, 'expired', '2026-11-29T12:00:00.000Z', 'justin');
            await repo.addTrayLine(getConn(), ownerId, tray.id, 'done', 'Done: tray', null);
            await repo.addTrayLine(getConn(), ownerId, sent.id, 'done', 'Done: sent', null);
            await getConn().execute("UPDATE waiting_cards SET status = 'sent' WHERE id = ?", [sent.id]);

            const cards = await repo.listOpenCards(getConn(), ownerId, NOW);

            expect(cards.map((c) => c.external_id)).toEqual([open.external_id, 'expired']);
            expect(cards[1].snoozed_until).toBe('2026-11-29T12:00:00.000Z');
        });

        it('snoozeCard returns null for another owner and removeCard deletes its unsent lines', async () => {
            const card = await makeCard('c1');
            const line = await repo.addTrayLine(getConn(), ownerId, card.id, 'done', 'Done: c1', null);

            expect(await repo.snoozeCard(getConn(), otherId, 'c1', NOW, 'justin')).toBeNull();
            expect(await repo.removeCard(getConn(), otherId, 'c1')).toBe(false);
            expect(await repo.removeCard(getConn(), ownerId, 'c1')).toBe(true);
            expect(await repo.removeCard(getConn(), ownerId, 'c1')).toBe(false);
            expect(await repo.findCard(getConn(), ownerId, 'c1')).toBeNull();
            expect(await repo.listTray(getConn(), ownerId)).toEqual([]);
            expect(line.id).toEqual(expect.any(Number));
        });
    });

    describe('tray', () => {
        it('addTrayLine moves the card to tray and listTray shows card id and title', async () => {
            const card = await makeCard('c1');
            const line = await repo.addTrayLine(getConn(), ownerId, card.id, 'reply', 'Reply on c1', 'Yes please');

            expect(line).toMatchObject({ kind: 'reply', line: 'Reply on c1', reply_text: 'Yes please', batch_id: null });
            expect((await repo.findCard(getConn(), ownerId, 'c1')).status).toBe('tray');
            expect(await repo.listTray(getConn(), ownerId)).toEqual([
                expect.objectContaining({ id: line.id, card_external_id: 'c1', title: 'Pick a venue' }),
            ]);
            expect(await repo.listTray(getConn(), otherId)).toEqual([]);
        });

        it('addTrayLine returns null for a card that is not the owner', async () => {
            const card = await makeCard('c1');

            expect(await repo.addTrayLine(getConn(), otherId, card.id, 'done', 'x', null)).toBeNull();
        });

        it('undoTrayLine deletes an unsent line and reopens the card', async () => {
            const card = await makeCard('c1');
            const line = await repo.addTrayLine(getConn(), ownerId, card.id, 'done', 'Done: c1', null);

            expect(await repo.undoTrayLine(getConn(), otherId, line.id)).toBe(false);
            expect(await repo.undoTrayLine(getConn(), ownerId, line.id)).toBe(true);
            expect(await repo.listTray(getConn(), ownerId)).toEqual([]);
            expect((await repo.findCard(getConn(), ownerId, 'c1')).status).toBe('open');
        });

        it('undoTrayLine removes the line of a done card and leaves it done', async () => {
            const card = await makeCard('c1');
            const line = await repo.addTrayLine(getConn(), ownerId, card.id, 'done', 'Done: c1', null);
            await repo.closeCard(getConn(), ownerId, 'c1');

            expect(await repo.undoTrayLine(getConn(), ownerId, line.id)).toBe(true);
            expect(await repo.listTray(getConn(), ownerId)).toEqual([]);
            expect((await repo.findCard(getConn(), ownerId, 'c1')).status).toBe('done');
        });

        it('keeps the card in the tray while another unsent line remains', async () => {
            const card = await makeCard('c1');
            const first = await repo.addTrayLine(getConn(), ownerId, card.id, 'reply', 'one', 'a');
            await repo.addTrayLine(getConn(), ownerId, card.id, 'reply', 'two', 'b');

            await repo.undoTrayLine(getConn(), ownerId, first.id);

            expect((await repo.findCard(getConn(), ownerId, 'c1')).status).toBe('tray');
        });

        it('cannot undo a sent line', async () => {
            const card = await makeCard('c1');
            const line = await repo.addTrayLine(getConn(), ownerId, card.id, 'done', 'Done: c1', null);
            await repo.sendTray(getConn(), ownerId, 'justin', NOW);

            expect(await repo.undoTrayLine(getConn(), ownerId, line.id)).toBe(false);
            expect((await repo.findCard(getConn(), ownerId, 'c1')).status).toBe('sent');
        });
    });

    describe('sendTray', () => {
        it('leaves a done card done', async () => {
            const card = await makeCard('c1');
            await repo.addTrayLine(getConn(), ownerId, card.id, 'reply', 'Reply on c1', 'a');
            await repo.closeCard(getConn(), ownerId, 'c1');

            const batch = await repo.sendTray(getConn(), ownerId, 'justin', NOW);

            expect(batch.lines.map((l) => l.line)).toEqual(['Reply on c1']);
            expect((await repo.findCard(getConn(), ownerId, 'c1')).status).toBe('done');
        });

        it('returns null with no lines', async () => {
            expect(await repo.sendTray(getConn(), ownerId, 'justin', NOW)).toBeNull();
        });

        it('batches all unsent lines oldest first joined by newlines and marks cards sent', async () => {
            const a = await makeCard('a');
            const b = await makeCard('b');
            const theirs = await makeCard('t', otherId);
            const later = await repo.addTrayLine(getConn(), ownerId, a.id, 'done', 'second', null);
            const earlier = await repo.addTrayLine(getConn(), ownerId, b.id, 'done', 'first', null);
            await repo.addTrayLine(getConn(), otherId, theirs.id, 'done', 'theirs', null);
            await setLineTime(later.id, '2026-11-29 11:00:00.000');
            await setLineTime(earlier.id, '2026-11-29 10:00:00.000');

            const batch = await repo.sendTray(getConn(), ownerId, 'auto', NOW);

            expect(batch).toMatchObject({ text: 'first\nsecond', sent_at: NOW, sent_by: 'auto', received_at: null });
            expect(batch.lines.map((l) => l.id)).toEqual([earlier.id, later.id]);
            expect(await repo.listTray(getConn(), ownerId)).toEqual([]);
            expect((await repo.findCard(getConn(), ownerId, 'a')).status).toBe('sent');
            expect((await repo.findCard(getConn(), otherId, 't')).status).toBe('tray');
            expect(await repo.sendTray(getConn(), ownerId, 'justin', NOW)).toBeNull();
        });
    });

    describe('batches', () => {
        it('lists unreceived batches per owner and markReceived stamps the first receipt', async () => {
            const a = await makeCard('a');
            const theirs = await makeCard('t', otherId);
            await repo.addTrayLine(getConn(), ownerId, a.id, 'done', 'Done: a', null);
            await repo.addTrayLine(getConn(), otherId, theirs.id, 'done', 'Done: t', null);
            const batch = await repo.sendTray(getConn(), ownerId, 'justin', NOW);
            await repo.sendTray(getConn(), otherId, 'justin', NOW);

            const pending = await repo.listUnreceivedBatches(getConn(), ownerId);
            expect(pending).toEqual([expect.objectContaining({ id: batch.id, text: 'Done: a' })]);
            expect(pending[0].sent_at).toMatch(ISO_Z);

            expect(await repo.markReceived(getConn(), otherId, batch.id, NOW)).toBeNull();
            expect(await repo.listUnreceivedBatches(getConn(), ownerId)).toHaveLength(1);

            const received = await repo.markReceived(getConn(), ownerId, batch.id, NOW);
            expect(received.received_at).toBe(NOW);
            const again = await repo.markReceived(getConn(), ownerId, batch.id, '2026-11-29T13:00:00.000Z');
            expect(again.received_at).toBe(NOW);
            expect(await repo.listUnreceivedBatches(getConn(), ownerId)).toEqual([]);
        });
    });

    describe('findLastBatch', () => {
        it('gives the owner newest batch with its lines, received or not, or null', async () => {
            expect(await repo.findLastBatch(getConn(), ownerId)).toBeNull();
            const a = await makeCard('a');
            const b = await makeCard('b');
            const theirs = await makeCard('t', otherId);
            await repo.addTrayLine(getConn(), ownerId, a.id, 'done', 'Done: a', null);
            await repo.sendTray(getConn(), ownerId, 'justin', '2026-11-29T10:00:00.000Z');
            await repo.addTrayLine(getConn(), ownerId, b.id, 'done', 'Done: b', null);
            const newest = await repo.sendTray(getConn(), ownerId, 'auto', NOW);
            await repo.addTrayLine(getConn(), otherId, theirs.id, 'done', 'Done: t', null);
            await repo.sendTray(getConn(), otherId, 'justin', '2026-11-29T13:00:00.000Z');
            await repo.markReceived(getConn(), ownerId, newest.id, NOW);

            const last = await repo.findLastBatch(getConn(), ownerId);

            expect(last).toMatchObject({ id: newest.id, text: 'Done: b', sent_by: 'auto', received_at: NOW });
            expect(last.lines.map((l) => l.line)).toEqual(['Done: b']);
        });
    });

    describe('ownersWithDueTray', () => {
        it('lists owners whose newest unsent line is at or before the cutoff', async () => {
            const a = await makeCard('a');
            const b = await makeCard('b');
            const c = await makeCard('c', otherId);
            const old = await repo.addTrayLine(getConn(), ownerId, a.id, 'done', 'x', null);
            const fresh = await repo.addTrayLine(getConn(), ownerId, b.id, 'done', 'y', null);
            const theirs = await repo.addTrayLine(getConn(), otherId, c.id, 'done', 'z', null);
            await setLineTime(old.id, '2026-11-29 08:00:00.000');
            await setLineTime(fresh.id, '2026-11-29 11:00:00.000');
            await setLineTime(theirs.id, '2026-11-29 10:00:00.000');

            const due = (cutoff) => repo.ownersWithDueTray(getConn(), cutoff);
            const only = (ids) => ids.filter((id) => id === ownerId || id === otherId);

            expect(only(await due('2026-11-29T10:00:00.000Z'))).toEqual([otherId]);
            expect(only(await due('2026-11-29T11:00:00.000Z'))).toEqual([ownerId, otherId]);
            expect(only(await due('2026-11-29T07:59:59.999Z'))).toEqual([]);
        });
    });

    describe('justin cards', () => {
        it('createJustinCard makes an open justin card with a j- id and formatted due fields', async () => {
            const card = await repo.createJustinCard(getConn(), ownerId, {
                title: 'Buy milk',
                dueDate: '2026-12-08',
                dueTime: '09:30',
                timeZone: 'America/Chicago',
                trigger: 'arrive',
            });

            expect(card).toMatchObject({
                external_id: `j-${card.id}`,
                card_owner: 'justin',
                title: 'Buy milk',
                weight: 'whenever',
                status: 'open',
                updated_by: 'justin',
                due_date: '2026-12-08',
                due_time: '09:30',
                time_zone: 'America/Chicago',
                place_id: null,
                location_trigger: 'arrive',
            });
            expect(card.created_at).toMatch(ISO_Z);
        });

        it('createJustinCard defaults the optional fields', async () => {
            const card = await repo.createJustinCard(getConn(), ownerId, { title: 'Bare' });

            expect(card).toMatchObject({ due_date: null, due_time: null, time_zone: null, location_trigger: 'none' });
        });

        it('updateJustinCard changes only the given fields, clears with null, and ignores bourne cards', async () => {
            const card = await repo.createJustinCard(getConn(), ownerId, { title: 'Old', dueDate: '2026-12-08', dueTime: '09:30' });
            const bourne = await makeCard('b1');

            const updated = await repo.updateJustinCard(getConn(), ownerId, card.external_id, { title: 'New', dueTime: null });

            expect(updated).toMatchObject({ title: 'New', due_date: '2026-12-08', due_time: null, updated_by: 'justin' });
            expect(await repo.updateJustinCard(getConn(), ownerId, 'b1', { title: 'Hijack' })).toBeNull();
            expect(await repo.updateJustinCard(getConn(), otherId, card.external_id, { title: 'Hijack' })).toBeNull();
            expect((await repo.findCard(getConn(), ownerId, 'b1')).title).toBe(bourne.title);
        });

        it('closeCard sets done and a closed_at, scoped to the owner', async () => {
            const card = await makeCard('c1');

            expect(await repo.closeCard(getConn(), otherId, 'c1')).toBeNull();
            const closed = await repo.closeCard(getConn(), ownerId, 'c1');
            const [[row]] = await getConn().execute('SELECT closed_at FROM waiting_cards WHERE id = ?', [card.id]);

            expect(closed.status).toBe('done');
            expect(row.closed_at).not.toBeNull();
        });

        it('listOpenCards omits done cards', async () => {
            await makeCard('keep');
            await makeCard('gone');
            await repo.closeCard(getConn(), ownerId, 'gone');

            const cards = await repo.listOpenCards(getConn(), ownerId, NOW);

            expect(cards.map((c) => c.external_id)).toEqual(['keep']);
        });

        it('a bourne upsert of a new id makes a bourne card and never changes card_owner', async () => {
            const created = await makeCard('n1');
            const justin = await repo.createJustinCard(getConn(), ownerId, { title: 'Mine' });

            await repo.upsertCard(getConn(), ownerId, justin.external_id, { ...CARD, title: 'Overwritten' }, 'bourne');

            expect(created.card_owner).toBe('bourne');
            expect((await repo.findCard(getConn(), ownerId, justin.external_id)).card_owner).toBe('justin');
        });
    });

    describe('waitingCardTagsRepo', () => {
        it('links, reports duplicates, unlinks, and maps cards to tags sorted by name', async () => {
            const a = await repo.createJustinCard(getConn(), ownerId, { title: 'A' });
            const b = await repo.createJustinCard(getConn(), ownerId, { title: 'B' });
            const bare = await repo.createJustinCard(getConn(), ownerId, { title: 'Bare' });
            const work = await tagsRepo.findOrCreate(getConn(), ownerId, 'Work');
            const home = await tagsRepo.findOrCreate(getConn(), ownerId, 'Home');

            expect(await cardTagsRepo.link(getConn(), a.id, work.id)).toBe(true);
            expect(await cardTagsRepo.link(getConn(), a.id, work.id)).toBe(false);
            await cardTagsRepo.link(getConn(), a.id, home.id);
            await cardTagsRepo.link(getConn(), b.id, work.id);

            const map = await cardTagsRepo.tagsForCards(getConn(), [a.id, b.id, bare.id]);
            expect(map.get(a.id)).toEqual([{ id: home.id, name: 'Home' }, { id: work.id, name: 'Work' }]);
            expect(map.get(b.id)).toEqual([{ id: work.id, name: 'Work' }]);
            expect(map.has(bare.id)).toBe(false);
            expect((await cardTagsRepo.tagsForCards(getConn(), [])).size).toBe(0);

            expect(await cardTagsRepo.unlink(getConn(), a.id, home.id)).toBe(true);
            expect(await cardTagsRepo.unlink(getConn(), a.id, home.id)).toBe(false);
        });
    });
});
