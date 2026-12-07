'use strict';

const pool = require('../../src/db/db');
const { assertTestDatabase } = require('../helpers/db');

const TABLES = {
    reminder_tags: [
        { name: 'id', type: 'int unsigned', nullable: false },
        { name: 'owner_id', type: 'int unsigned', nullable: false },
        { name: 'name', type: 'varchar(32)', nullable: false },
        { name: 'created_at', type: 'timestamp', nullable: false },
    ],
    reminder_tag_links: [
        { name: 'reminder_id', type: 'int unsigned', nullable: false },
        { name: 'tag_id', type: 'int unsigned', nullable: false },
    ],
};

const FKS = {
    reminder_tags: [{ col: 'owner_id', ref: 'users', rule: 'CASCADE' }],
    reminder_tag_links: [
        { col: 'reminder_id', ref: 'reminders', rule: 'CASCADE' },
        { col: 'tag_id', ref: 'reminder_tags', rule: 'CASCADE' },
    ],
};

const query = async (sql, params) => (await pool.query(sql, params))[0];

const indexesOf = async (table) => {
    const rows = await query(
        `SELECT INDEX_NAME AS name, NON_UNIQUE AS nonUnique, COLUMN_NAME AS col
           FROM information_schema.STATISTICS
          WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?
          ORDER BY INDEX_NAME, SEQ_IN_INDEX`,
        [table]
    );
    const byName = {};
    rows.forEach((r) => {
        byName[r.name] = byName[r.name] || { name: r.name, unique: !r.nonUnique, columns: [] };
        byName[r.name].columns.push(r.col);
    });
    return Object.values(byName);
};

describe('reminder tags schema on the test database', () => {
    beforeAll(() => assertTestDatabase());
    afterAll(() => pool.end());

    describe.each(Object.entries(TABLES))('%s', (table, expected) => {
        it('has exactly the named columns with their types and nullability', async () => {
            const cols = await query(
                `SELECT COLUMN_NAME AS name, COLUMN_TYPE AS type, IS_NULLABLE AS nullable
                   FROM information_schema.COLUMNS
                  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?`,
                [table]
            );
            expect(cols.map((c) => c.name).sort()).toEqual(expected.map((c) => c.name).sort());
            expected.forEach((want) => {
                const got = cols.find((c) => c.name === want.name);
                expect({ name: got.name, type: got.type, nullable: got.nullable === 'YES' }).toEqual(want);
            });
        });

        it('has exactly the expected foreign keys and delete rules', async () => {
            const fks = await query(
                `SELECT k.COLUMN_NAME AS col, k.REFERENCED_TABLE_NAME AS ref, r.DELETE_RULE AS rule
                   FROM information_schema.KEY_COLUMN_USAGE k
                   JOIN information_schema.REFERENTIAL_CONSTRAINTS r
                     ON r.CONSTRAINT_SCHEMA = k.TABLE_SCHEMA AND r.CONSTRAINT_NAME = k.CONSTRAINT_NAME
                  WHERE k.TABLE_SCHEMA = DATABASE() AND k.TABLE_NAME = ? AND k.REFERENCED_TABLE_NAME IS NOT NULL
                  ORDER BY k.COLUMN_NAME`,
                [table]
            );
            expect(fks.map((f) => ({ col: f.col, ref: f.ref, rule: f.rule }))).toEqual(FKS[table]);
        });
    });

    it('gives tag names a case-insensitive collation', async () => {
        const [row] = await query(
            `SELECT COLLATION_NAME AS collation FROM information_schema.COLUMNS
              WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'reminder_tags' AND COLUMN_NAME = 'name'`
        );
        expect(row.collation).toMatch(/^utf8mb4_.*_ci$/);
    });

    it('keys tags by (owner_id, name) uniquely', async () => {
        const indexes = await indexesOf('reminder_tags');
        expect(indexes).toContainEqual(expect.objectContaining({ unique: true, columns: ['owner_id', 'name'] }));
    });

    it('keys links by (reminder_id, tag_id) and indexes tag_id', async () => {
        const indexes = await indexesOf('reminder_tag_links');
        expect(indexes).toContainEqual({ name: 'PRIMARY', unique: true, columns: ['reminder_id', 'tag_id'] });
        expect(indexes).toContainEqual(expect.objectContaining({ unique: false, columns: ['tag_id'] }));
    });

    it('rejects tag work when Work already exists for the same owner', async () => {
        const conn = await pool.getConnection();
        try {
            await conn.beginTransaction();
            const [u] = await conn.query(
                "INSERT INTO users (name, email, password) VALUES ('t', CONCAT('tags-', UUID(), '@x.test'), 'x')"
            );
            const insert = (name) =>
                conn.query('INSERT INTO reminder_tags (owner_id, name) VALUES (?, ?)', [u.insertId, name]);
            await insert('Work');
            await expect(insert('work')).rejects.toMatchObject({ code: 'ER_DUP_ENTRY' });
        } finally {
            await conn.rollback();
            conn.release();
        }
    });

    it('removes links when the reminder or the tag goes, and tags when the owner goes', async () => {
        const conn = await pool.getConnection();
        try {
            await conn.beginTransaction();
            const [u] = await conn.query(
                "INSERT INTO users (name, email, password) VALUES ('t', CONCAT('tags-', UUID(), '@x.test'), 'x')"
            );
            const reminder = async () =>
                (await conn.query("INSERT INTO reminders (owner_id, title, time_zone) VALUES (?, 'r', 'UTC')", [u.insertId]))[0]
                    .insertId;
            const tag = async (name) =>
                (await conn.query('INSERT INTO reminder_tags (owner_id, name) VALUES (?, ?)', [u.insertId, name]))[0]
                    .insertId;
            const count = async () =>
                Number(
                    (
                        await conn.query(
                            `SELECT COUNT(*) AS n FROM reminder_tag_links l
                               JOIN reminder_tags t ON t.id = l.tag_id WHERE t.owner_id = ?`,
                            [u.insertId]
                        )
                    )[0][0].n
                );
            const r1 = await reminder();
            const r2 = await reminder();
            const t1 = await tag('a');
            const t2 = await tag('b');
            await conn.query('INSERT INTO reminder_tag_links (reminder_id, tag_id) VALUES (?, ?), (?, ?)', [r1, t1, r2, t2]);
            expect(await count()).toBe(2);
            await conn.query('DELETE FROM reminders WHERE id = ?', [r1]);
            expect(await count()).toBe(1);
            await conn.query('DELETE FROM reminder_tags WHERE id = ?', [t2]);
            expect(await count()).toBe(0);
            await conn.query('DELETE FROM users WHERE id = ?', [u.insertId]);
            const [left] = await conn.query('SELECT id FROM reminder_tags WHERE owner_id = ?', [u.insertId]);
            expect(left).toHaveLength(0);
        } finally {
            await conn.rollback();
            conn.release();
        }
    });
});
