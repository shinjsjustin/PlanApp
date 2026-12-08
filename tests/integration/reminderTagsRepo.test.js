'use strict';

const { useTransaction, createTestUser } = require('../helpers/db');
const tagsRepo = require('../../src/db/repositories/reminderTagsRepo');
const cardTagsRepo = require('../../src/db/repositories/waitingCardTagsRepo');
const waitingRepo = require('../../src/db/repositories/waitingRepo');
const remindersRepo = require('../../src/db/repositories/remindersRepo');

const getConn = useTransaction();

const makeReminder = (conn, ownerId, title = 'Call') =>
    remindersRepo.create(conn, { ownerId, title, timeZone: 'UTC' });

describe('reminderTagsRepo', () => {
    it('findOrCreate returns the same tag for names differing only in case, per owner', async () => {
        const conn = getConn();
        const ownerId = await createTestUser(conn);
        const otherId = await createTestUser(conn);

        const work = await tagsRepo.findOrCreate(conn, ownerId, 'Work');
        const again = await tagsRepo.findOrCreate(conn, ownerId, 'work');
        const others = await tagsRepo.findOrCreate(conn, otherId, 'work');

        expect(again).toEqual(work);
        expect(work).toMatchObject({ name: 'Work' });
        expect(others.id).not.toBe(work.id);
    });

    it('link returns true when added and false when already linked; unlink returns true when removed', async () => {
        const conn = getConn();
        const ownerId = await createTestUser(conn);
        const reminder = await makeReminder(conn, ownerId);
        const tag = await tagsRepo.findOrCreate(conn, ownerId, 'Work');

        expect(await tagsRepo.link(conn, reminder.id, tag.id)).toBe(true);
        expect(await tagsRepo.link(conn, reminder.id, tag.id)).toBe(false);
        expect(await tagsRepo.unlink(conn, reminder.id, tag.id)).toBe(true);
        expect(await tagsRepo.unlink(conn, reminder.id, tag.id)).toBe(false);
    });

    it('removeOrphans deletes only the owner\'s unlinked tags', async () => {
        const conn = getConn();
        const ownerId = await createTestUser(conn);
        const otherId = await createTestUser(conn);
        const reminder = await makeReminder(conn, ownerId);
        const kept = await tagsRepo.findOrCreate(conn, ownerId, 'Kept');
        await tagsRepo.findOrCreate(conn, ownerId, 'Orphan');
        const otherOrphan = await tagsRepo.findOrCreate(conn, otherId, 'Theirs');
        await tagsRepo.link(conn, reminder.id, kept.id);

        await tagsRepo.removeOrphans(conn, ownerId);

        const [mine] = await conn.execute('SELECT name FROM reminder_tags WHERE owner_id = ?', [ownerId]);
        const [theirs] = await conn.execute('SELECT id FROM reminder_tags WHERE owner_id = ?', [otherId]);
        expect(mine.map((r) => r.name)).toEqual(['Kept']);
        expect(theirs.map((r) => r.id)).toEqual([otherOrphan.id]);
    });

    it('tagsFor maps reminder ids to tags sorted by name, with no entry for untagged reminders', async () => {
        const conn = getConn();
        const ownerId = await createTestUser(conn);
        const a = await makeReminder(conn, ownerId, 'A');
        const b = await makeReminder(conn, ownerId, 'B');
        const bare = await makeReminder(conn, ownerId, 'Bare');
        const work = await tagsRepo.findOrCreate(conn, ownerId, 'Work');
        const home = await tagsRepo.findOrCreate(conn, ownerId, 'Home');
        await tagsRepo.link(conn, a.id, work.id);
        await tagsRepo.link(conn, a.id, home.id);
        await tagsRepo.link(conn, b.id, work.id);

        const map = await tagsRepo.tagsFor(conn, [a.id, b.id, bare.id]);

        expect(map.get(a.id)).toEqual([{ id: home.id, name: 'Home' }, { id: work.id, name: 'Work' }]);
        expect(map.get(b.id)).toEqual([{ id: work.id, name: 'Work' }]);
        expect(map.has(bare.id)).toBe(false);
        expect((await tagsRepo.tagsFor(conn, [])).size).toBe(0);
    });

    it('copyLinks gives the target the same tags', async () => {
        const conn = getConn();
        const ownerId = await createTestUser(conn);
        const from = await makeReminder(conn, ownerId, 'From');
        const to = await makeReminder(conn, ownerId, 'To');
        const work = await tagsRepo.findOrCreate(conn, ownerId, 'Work');
        const home = await tagsRepo.findOrCreate(conn, ownerId, 'Home');
        await tagsRepo.link(conn, from.id, work.id);
        await tagsRepo.link(conn, from.id, home.id);

        await tagsRepo.copyLinks(conn, from.id, to.id);

        const map = await tagsRepo.tagsFor(conn, [to.id]);
        expect(map.get(to.id)).toEqual([{ id: home.id, name: 'Home' }, { id: work.id, name: 'Work' }]);
    });

    it('findById and listByOwner rows carry tags sorted by name, [] when none, loaded in one query', async () => {
        const conn = getConn();
        const ownerId = await createTestUser(conn);
        const a = await makeReminder(conn, ownerId, 'A');
        const b = await makeReminder(conn, ownerId, 'B');
        const work = await tagsRepo.findOrCreate(conn, ownerId, 'Work');
        const home = await tagsRepo.findOrCreate(conn, ownerId, 'Home');
        await tagsRepo.link(conn, a.id, work.id);
        await tagsRepo.link(conn, a.id, home.id);

        expect((await remindersRepo.findById(conn, a.id)).tags).toEqual([
            { id: home.id, name: 'Home' }, { id: work.id, name: 'Work' },
        ]);
        expect((await remindersRepo.findById(conn, b.id)).tags).toEqual([]);

        const spy = jest.spyOn(conn, 'execute');
        const rows = await remindersRepo.listByOwner(conn, ownerId);
        const tagQueries = spy.mock.calls.filter(([sql]) => sql.includes('reminder_tag_links'));
        spy.mockRestore();

        expect(rows.map((r) => [r.title, r.tags.length])).toEqual([['A', 2], ['B', 0]]);
        expect(tagQueries).toHaveLength(1);
    });

    it('removeOrphans keeps a tag that only a waiting card uses', async () => {
        const conn = getConn();
        const ownerId = await createTestUser(conn);
        const card = await waitingRepo.createJustinCard(conn, ownerId, { title: 'Card' });
        const used = await tagsRepo.findOrCreate(conn, ownerId, 'Used');
        await tagsRepo.findOrCreate(conn, ownerId, 'Orphan');
        await cardTagsRepo.link(conn, card.id, used.id);

        await tagsRepo.removeOrphans(conn, ownerId);

        const [rows] = await conn.execute('SELECT name FROM reminder_tags WHERE owner_id = ?', [ownerId]);
        expect(rows.map((r) => r.name)).toEqual(['Used']);
    });
});
