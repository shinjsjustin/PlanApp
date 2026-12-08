'use strict';

const { useTransaction, createTestUser } = require('../helpers/db');
const placesRepo = require('../../src/db/repositories/placesRepo');
const remindersRepo = require('../../src/db/repositories/remindersRepo');
const tagsRepo = require('../../src/db/repositories/reminderTagsRepo');
const cardTagsRepo = require('../../src/db/repositories/waitingCardTagsRepo');
const waitingRepo = require('../../src/db/repositories/waitingRepo');
const { runMove } = require('../../scripts/moveRemindersToCards');

const getConn = useTransaction();

const count = async (conn, table) => {
    const [rows] = await conn.execute(`SELECT COUNT(*) AS n FROM ${table}`);
    return rows[0].n;
};

const seed = async (conn) => {
    const ownerId = await createTestUser(conn);
    const place = await placesRepo.create(conn, { ownerId, name: 'Gym' });
    const full = await remindersRepo.create(conn, {
        ownerId,
        title: 'Pay rent',
        placeId: place.id,
        dueDate: '2026-12-20',
        dueTime: '09:30:00',
        timeZone: 'America/Chicago',
        alertAt: '2026-12-20 14:00:00',
        trigger: 'arrive',
    });
    const plain = await remindersRepo.create(conn, { ownerId, title: 'Call mom', timeZone: 'UTC' });
    const done = await remindersRepo.create(conn, { ownerId, title: 'Done one', timeZone: 'UTC' });
    const dismissed = await remindersRepo.create(conn, { ownerId, title: 'Dismissed one', timeZone: 'UTC' });
    await remindersRepo.update(conn, done.id, { status: 'done' });
    await remindersRepo.update(conn, dismissed.id, { status: 'dismissed' });
    const work = await tagsRepo.findOrCreate(conn, ownerId, 'Work');
    const home = await tagsRepo.findOrCreate(conn, ownerId, 'Home');
    await tagsRepo.link(conn, full.id, work.id);
    await tagsRepo.link(conn, full.id, home.id);
    await tagsRepo.link(conn, done.id, work.id);
    return { ownerId, place, full, plain, done, dismissed, work, home };
};

describe('runMove', () => {
    it('turns each open reminder into a justin card r-<id> with its fields and tags', async () => {
        const conn = getConn();
        const { ownerId, place, full, plain, work, home } = await seed(conn);

        const result = await runMove({ ownerId, apply: true });

        expect(result).toMatchObject({ applied: true, cards: 2, tags: 2 });
        const card = await waitingRepo.findCard(conn, ownerId, `r-${full.id}`);
        expect(card).toMatchObject({
            card_owner: 'justin',
            title: 'Pay rent',
            due_date: '2026-12-20',
            due_time: '09:30',
            time_zone: 'America/Chicago',
            place_id: place.id,
            location_trigger: 'arrive',
            weight: 'whenever',
            status: 'open',
            updated_by: 'justin',
        });
        const [[stored]] = await conn.execute(
            "SELECT source_reminder_id, DATE_FORMAT(alert_at, '%Y-%m-%d %H:%i:%s') AS alert_at FROM waiting_cards WHERE id = ?",
            [card.id]
        );
        expect(stored).toEqual({ source_reminder_id: full.id, alert_at: '2026-12-20 14:00:00' });
        const tags = await cardTagsRepo.tagsForCards(conn, [card.id]);
        expect(tags.get(card.id).map((tag) => tag.id).sort()).toEqual([work.id, home.id].sort());
        const plainCard = await waitingRepo.findCard(conn, ownerId, `r-${plain.id}`);
        expect(plainCard).toMatchObject({ card_owner: 'justin', title: 'Call mom', location_trigger: 'none' });
    });

    it('does not copy done or dismissed reminders', async () => {
        const conn = getConn();
        const { ownerId, done, dismissed } = await seed(conn);

        await runMove({ ownerId, apply: true });

        expect(await waitingRepo.findCard(conn, ownerId, `r-${done.id}`)).toBeNull();
        expect(await waitingRepo.findCard(conn, ownerId, `r-${dismissed.id}`)).toBeNull();
    });

    it('adds no cards or tag links on a second run', async () => {
        const conn = getConn();
        const { ownerId } = await seed(conn);
        await runMove({ ownerId, apply: true });
        const cardsBefore = await count(conn, 'waiting_cards');
        const linksBefore = await count(conn, 'waiting_card_tags');

        const again = await runMove({ ownerId, apply: true });

        expect(again).toMatchObject({ cards: 0, tags: 0 });
        expect(await count(conn, 'waiting_cards')).toBe(cardsBefore);
        expect(await count(conn, 'waiting_card_tags')).toBe(linksBefore);
    });

    it('leaves reminders and reminder_tag_links row counts unchanged', async () => {
        const conn = getConn();
        const { ownerId } = await seed(conn);
        const remindersBefore = await count(conn, 'reminders');
        const linksBefore = await count(conn, 'reminder_tag_links');

        await runMove({ ownerId, apply: true });

        expect(await count(conn, 'reminders')).toBe(remindersBefore);
        expect(await count(conn, 'reminder_tag_links')).toBe(linksBefore);
    });

    it('only moves the given owner reminders', async () => {
        const conn = getConn();
        const { ownerId } = await seed(conn);
        const otherId = await createTestUser(conn);
        const theirs = await remindersRepo.create(conn, { ownerId: otherId, title: 'Theirs', timeZone: 'UTC' });

        await runMove({ ownerId, apply: true });

        expect(await waitingRepo.findCard(conn, otherId, `r-${theirs.id}`)).toBeNull();
    });

    it('writes nothing on a dry run and reports how many it would move', async () => {
        const conn = getConn();
        const { ownerId } = await seed(conn);
        const cardsBefore = await count(conn, 'waiting_cards');
        const linksBefore = await count(conn, 'waiting_card_tags');

        const result = await runMove({ ownerId, apply: false });

        expect(result).toEqual({ applied: false, wouldMove: 2 });
        expect(await count(conn, 'waiting_cards')).toBe(cardsBefore);
        expect(await count(conn, 'waiting_card_tags')).toBe(linksBefore);
    });

    it('dry run counts only reminders not already moved', async () => {
        const conn = getConn();
        const { ownerId } = await seed(conn);
        await runMove({ ownerId, apply: true });

        expect(await runMove({ ownerId, apply: false })).toEqual({ applied: false, wouldMove: 0 });
    });
});
