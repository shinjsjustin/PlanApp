'use strict';

const { useTransaction, createTestUser } = require('../helpers/db');
const cardsRepo = require('../../src/db/repositories/bodyCardsRepo');
const entriesRepo = require('../../src/db/repositories/bodyEntriesRepo');

const getConn = useTransaction();

const newCard = (conn, ownerId, extra = {}) =>
    cardsRepo.create(conn, {
        ownerId, name: 'Row', measure: 'reps', main: ['biceps'], secondary: [], ...extra,
    });

const log = (conn, cardId, extra = {}) =>
    entriesRepo.create(conn, {
        cardId, doneOn: '2026-10-20', sets: 3, amount: 10, measure: 'reps', pounds: null,
        actor: 'justin', ...extra,
    });

const setup = async () => {
    const conn = getConn();
    const ownerId = await createTestUser(conn);
    return { conn, ownerId };
};

describe('bodyCardsRepo', () => {
    it('create returns muscles in body area order with no history; findById is null when missing', async () => {
        const { conn, ownerId } = await setup();

        const card = await newCard(conn, ownerId, {
            starterKey: 'row', main: ['biceps', 'upper-back'], secondary: ['forearms', 'trapezius'],
        });

        expect(card).toMatchObject({
            owner_id: ownerId, starter_key: 'row', name: 'Row', measure: 'reps', archived_at: null,
            main: ['upper-back', 'biceps'], secondary: ['trapezius', 'forearms'],
            last_done_on: null, last_entry: null,
        });
        expect(await cardsRepo.findById(conn, card.id)).toEqual(card);
        expect(await cardsRepo.findById(conn, 0)).toBeNull();
    });

    it('create allows no starter key and no secondary areas', async () => {
        const { conn, ownerId } = await setup();

        const card = await cardsRepo.create(conn, { ownerId, name: 'Calf', measure: 'reps', main: ['calves'] });

        expect(card).toMatchObject({ starter_key: null, main: ['calves'], secondary: [] });
    });

    it('every card read carries last_done_on over any measure and the last entry in the current measure', async () => {
        const { conn, ownerId } = await setup();
        const card = await newCard(conn, ownerId, { secondary: ['forearms'] });
        const reps = await log(conn, card.id, { doneOn: '2026-10-20', pounds: 12.5 });
        await log(conn, card.id, { doneOn: '2026-10-25', measure: 'feet' });

        const found = await cardsRepo.findById(conn, card.id);
        const [listed] = await cardsRepo.listByOwner(conn, ownerId);

        expect(found).toMatchObject({
            main: ['biceps'], secondary: ['forearms'], last_done_on: '2026-10-25',
        });
        expect(found.last_entry).toMatchObject({
            id: reps.id, done_on: '2026-10-20', sets: 3, amount: 10, measure: 'reps', pounds: 12.5,
        });
        expect(listed).toEqual(found);
    });

    it('the last entry is the latest by date then id, and returns when the measure is switched back', async () => {
        const { conn, ownerId } = await setup();
        const card = await newCard(conn, ownerId);
        await log(conn, card.id, { doneOn: '2026-10-25' });
        const newest = await log(conn, card.id, { doneOn: '2026-10-25' });
        await log(conn, card.id, { doneOn: '2026-10-10' });

        expect((await cardsRepo.findById(conn, card.id)).last_entry.id).toBe(newest.id);

        const switched = await cardsRepo.update(conn, card.id, { measure: 'seconds' });
        expect(switched).toMatchObject({ measure: 'seconds', last_entry: null, last_done_on: '2026-10-25' });

        const back = await cardsRepo.update(conn, card.id, { measure: 'reps' });
        expect(back.last_entry.id).toBe(newest.id);
    });

    it('listByOwner returns active and archived cards of one owner, each with its own data', async () => {
        const { conn, ownerId } = await setup();
        const otherId = await createTestUser(conn);
        const a = await newCard(conn, ownerId, { name: 'A', main: ['abs'] });
        const b = await newCard(conn, ownerId, { name: 'B', main: ['quads'] });
        await newCard(conn, otherId);
        const entry = await log(conn, b.id);
        const archived = await cardsRepo.setArchived(conn, b.id, true);

        const rows = await cardsRepo.listByOwner(conn, ownerId);

        expect(archived.archived_at).not.toBeNull();
        expect(rows.map((r) => [r.id, r.main, r.last_entry && r.last_entry.id])).toEqual([
            [a.id, ['abs'], null],
            [b.id, ['quads'], entry.id],
        ]);
        expect((await cardsRepo.setArchived(conn, b.id, false)).archived_at).toBeNull();
    });

    it('listByOwner is empty for an owner with no cards', async () => {
        const { conn, ownerId } = await setup();

        expect(await cardsRepo.listByOwner(conn, ownerId)).toEqual([]);
    });

    it('update changes the name and replaces muscles as a whole only when given', async () => {
        const { conn, ownerId } = await setup();
        const card = await newCard(conn, ownerId, { secondary: ['forearms'] });

        const renamed = await cardsRepo.update(conn, card.id, { name: 'Pull' });
        expect(renamed).toMatchObject({ name: 'Pull', main: ['biceps'], secondary: ['forearms'] });

        const remapped = await cardsRepo.update(conn, card.id, { main: ['chest'] });
        expect(remapped).toMatchObject({ name: 'Pull', main: ['chest'], secondary: [] });

        expect(await cardsRepo.update(conn, 0, { name: 'Nope' })).toBeNull();
        expect(await cardsRepo.update(conn, 0, { main: ['abs'] })).toBeNull();
    });

    it('listIdentitiesByOwner gives name and starter_key, archived included', async () => {
        const { conn, ownerId } = await setup();
        const otherId = await createTestUser(conn);
        await newCard(conn, ownerId, { name: 'A', starterKey: 'row' });
        const b = await newCard(conn, ownerId, { name: 'B' });
        await newCard(conn, otherId, { name: 'C' });
        await cardsRepo.setArchived(conn, b.id, true);

        const identities = await cardsRepo.listIdentitiesByOwner(conn, ownerId);

        expect(identities.sort((x, y) => x.name.localeCompare(y.name))).toEqual([
            { name: 'A', starter_key: 'row' },
            { name: 'B', starter_key: null },
        ]);
    });
});

describe('bodyEntriesRepo', () => {
    it('create and findById give a date string and numeric or null pounds', async () => {
        const { conn, ownerId } = await setup();
        const card = await newCard(conn, ownerId);

        const entry = await log(conn, card.id, { pounds: 45.25, actor: 'bourne' });
        const bare = await log(conn, card.id);

        expect(entry).toMatchObject({
            card_id: card.id, done_on: '2026-10-20', sets: 3, amount: 10, measure: 'reps',
            pounds: 45.25, actor: 'bourne',
        });
        expect(bare.pounds).toBeNull();
        expect(await entriesRepo.findById(conn, entry.id)).toEqual(entry);
        expect(await entriesRepo.findById(conn, 0)).toBeNull();
    });

    it('listByCard returns that card newest first by date then id', async () => {
        const { conn, ownerId } = await setup();
        const card = await newCard(conn, ownerId);
        const other = await newCard(conn, ownerId, { name: 'Other' });
        const a = await log(conn, card.id, { doneOn: '2026-10-20' });
        const b = await log(conn, card.id, { doneOn: '2026-10-25' });
        const c = await log(conn, card.id, { doneOn: '2026-10-25' });
        await log(conn, other.id, { doneOn: '2026-10-30' });

        expect((await entriesRepo.listByCard(conn, card.id)).map((r) => r.id)).toEqual([c.id, b.id, a.id]);
    });

    it('listByRange is inclusive, owner-only, and includes archived cards with the card name', async () => {
        const { conn, ownerId } = await setup();
        const otherId = await createTestUser(conn);
        const card = await newCard(conn, ownerId);
        const gone = await newCard(conn, ownerId, { name: 'Gone' });
        const theirs = await newCard(conn, otherId);
        await log(conn, card.id, { doneOn: '2026-10-09' });
        const from = await log(conn, card.id, { doneOn: '2026-10-10' });
        const to = await log(conn, gone.id, { doneOn: '2026-10-20', pounds: 5 });
        await log(conn, card.id, { doneOn: '2026-10-21' });
        await log(conn, theirs.id, { doneOn: '2026-10-15' });
        await cardsRepo.setArchived(conn, gone.id, true);

        const rows = await entriesRepo.listByRange(conn, ownerId, '2026-10-10', '2026-10-20');

        expect(rows.map((r) => [r.id, r.card_name, r.done_on, r.pounds])).toEqual([
            [to.id, 'Gone', '2026-10-20', 5],
            [from.id, 'Row', '2026-10-10', null],
        ]);
    });

    it('update changes date, sets, amount and pounds but never measure or actor', async () => {
        const { conn, ownerId } = await setup();
        const card = await newCard(conn, ownerId);
        const entry = await log(conn, card.id, { pounds: 20 });

        const updated = await entriesRepo.update(conn, entry.id, {
            doneOn: '2026-10-21', sets: 4, amount: 12, pounds: null, measure: 'feet', actor: 'bourne',
        });

        expect(updated).toMatchObject({
            done_on: '2026-10-21', sets: 4, amount: 12, pounds: null, measure: 'reps', actor: 'justin',
        });
        expect(await entriesRepo.update(conn, 0, { sets: 1 })).toBeNull();
    });

    it('remove deletes the entry once', async () => {
        const { conn, ownerId } = await setup();
        const card = await newCard(conn, ownerId);
        const entry = await log(conn, card.id);

        expect(await entriesRepo.remove(conn, entry.id)).toBe(true);
        expect(await entriesRepo.remove(conn, entry.id)).toBe(false);
        expect((await cardsRepo.findById(conn, card.id)).last_done_on).toBeNull();
    });
});
