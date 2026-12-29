'use strict';

const pool = require('../../src/db/db');
const { assertTestDatabase } = require('../helpers/db');

const columnsOf = async (table) => {
    const [rows] = await pool.query(
        `SELECT COLUMN_NAME AS name, COLUMN_TYPE AS type, IS_NULLABLE AS nullable
           FROM information_schema.COLUMNS
          WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?
          ORDER BY ORDINAL_POSITION`,
        [table]
    );
    return rows.map((r) => [r.name, r.type, r.nullable]);
};

const indexesOf = async (table) => {
    const [rows] = await pool.query(
        `SELECT INDEX_NAME AS name, NON_UNIQUE AS nonUnique, COLUMN_NAME AS col
           FROM information_schema.STATISTICS
          WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?
          ORDER BY INDEX_NAME, SEQ_IN_INDEX`,
        [table]
    );
    const byName = {};
    rows.forEach((r) => {
        byName[r.name] = byName[r.name] || { unique: !Number(r.nonUnique), columns: [] };
        byName[r.name].columns.push(r.col);
    });
    return Object.values(byName);
};

const MEASURE = "enum('reps','feet','steps','seconds')";

describe('body schema on the test database', () => {
    beforeAll(() => assertTestDatabase());
    afterAll(() => pool.end());

    it('has body_cards with the specified columns', async () => {
        expect(await columnsOf('body_cards')).toEqual([
            ['id', 'int unsigned', 'NO'],
            ['owner_id', 'int unsigned', 'NO'],
            ['starter_key', 'varchar(40)', 'YES'],
            ['name', 'varchar(100)', 'NO'],
            ['measure', MEASURE, 'NO'],
            ['archived_at', 'timestamp', 'YES'],
            ['created_at', 'timestamp', 'NO'],
            ['updated_at', 'timestamp', 'NO'],
        ]);
    });

    it('has body_card_muscles keyed by card and area', async () => {
        expect(await columnsOf('body_card_muscles')).toEqual([
            ['card_id', 'int unsigned', 'NO'],
            ['area', 'varchar(30)', 'NO'],
            ['role', "enum('main','secondary')", 'NO'],
        ]);
        expect(await indexesOf('body_card_muscles')).toContainEqual({ unique: true, columns: ['card_id', 'area'] });
    });

    it('has body_entries with the specified columns and a card and date key', async () => {
        expect(await columnsOf('body_entries')).toEqual([
            ['id', 'int unsigned', 'NO'],
            ['card_id', 'int unsigned', 'NO'],
            ['done_on', 'date', 'NO'],
            ['sets', 'int unsigned', 'NO'],
            ['amount', 'int unsigned', 'NO'],
            ['measure', MEASURE, 'NO'],
            ['pounds', 'decimal(6,2)', 'YES'],
            ['actor', "enum('bourne','justin')", 'NO'],
            ['created_at', 'timestamp', 'NO'],
            ['updated_at', 'timestamp', 'NO'],
        ]);
        expect(await indexesOf('body_entries')).toContainEqual({ unique: false, columns: ['card_id', 'done_on'] });
    });

    describe('constraints', () => {
        let conn;
        let ownerId;

        const insertOwner = async () => {
            const [u] = await conn.query(
                "INSERT INTO users (name, email, password) VALUES ('t', CONCAT('bd-', UUID(), '@x.test'), 'x')"
            );
            return u.insertId;
        };
        const insertCard = async (owner, name, starterKey = null) => {
            const [c] = await conn.query(
                "INSERT INTO body_cards (owner_id, starter_key, name, measure) VALUES (?, ?, ?, 'reps')",
                [owner, starterKey, name]
            );
            return c.insertId;
        };
        const insertMuscle = (cardId, area, role) =>
            conn.query('INSERT INTO body_card_muscles (card_id, area, role) VALUES (?, ?, ?)', [cardId, area, role]);
        const insertEntry = (cardId, sets = 3, amount = 10) =>
            conn.query(
                `INSERT INTO body_entries (card_id, done_on, sets, amount, measure, actor)
                 VALUES (?, '2026-12-29', ?, ?, 'reps', 'justin')`,
                [cardId, sets, amount]
            );
        const countFor = async (table, column, id) => {
            const [rows] = await conn.query(`SELECT COUNT(*) AS n FROM ${table} WHERE ${column} = ?`, [id]);
            return Number(rows[0].n);
        };

        beforeEach(async () => {
            conn = await pool.getConnection();
            await conn.beginTransaction();
            ownerId = await insertOwner();
        });

        afterEach(async () => {
            await conn.rollback();
            conn.release();
        });

        it('rejects a second card with the same name for one owner', async () => {
            await insertCard(ownerId, 'Squat');
            await expect(insertCard(ownerId, 'Squat')).rejects.toMatchObject({ code: 'ER_DUP_ENTRY' });
        });

        it('rejects a second card with the same starter_key for one owner', async () => {
            await insertCard(ownerId, 'Squat', 'squat');
            await expect(insertCard(ownerId, 'Deep squat', 'squat')).rejects.toMatchObject({ code: 'ER_DUP_ENTRY' });
        });

        it('allows the same name and starter_key for another owner', async () => {
            await insertCard(ownerId, 'Squat', 'squat');
            const otherId = await insertOwner();
            await insertCard(otherId, 'Squat', 'squat');
            expect(await countFor('body_cards', 'owner_id', otherId)).toBe(1);
        });

        it('allows many null starter_keys for one owner', async () => {
            await insertCard(ownerId, 'Squat');
            await insertCard(ownerId, 'Lunge');
            expect(await countFor('body_cards', 'owner_id', ownerId)).toBe(2);
        });

        it('holds each area once per card', async () => {
            const cardId = await insertCard(ownerId, 'Squat');
            await insertMuscle(cardId, 'quads', 'main');
            await expect(insertMuscle(cardId, 'quads', 'secondary')).rejects.toMatchObject({ code: 'ER_DUP_ENTRY' });
        });

        it('rejects an entry with zero sets or a zero amount', async () => {
            const cardId = await insertCard(ownerId, 'Squat');
            await expect(insertEntry(cardId, 0, 10)).rejects.toMatchObject({ code: 'ER_CHECK_CONSTRAINT_VIOLATED' });
            await expect(insertEntry(cardId, 3, 0)).rejects.toMatchObject({ code: 'ER_CHECK_CONSTRAINT_VIOLATED' });
        });

        it('deletes cards, muscles and entries with the owner', async () => {
            const cardId = await insertCard(ownerId, 'Squat');
            await insertMuscle(cardId, 'quads', 'main');
            await insertEntry(cardId);
            await conn.query('DELETE FROM users WHERE id = ?', [ownerId]);
            expect(await countFor('body_cards', 'owner_id', ownerId)).toBe(0);
            expect(await countFor('body_card_muscles', 'card_id', cardId)).toBe(0);
            expect(await countFor('body_entries', 'card_id', cardId)).toBe(0);
        });
    });
});
