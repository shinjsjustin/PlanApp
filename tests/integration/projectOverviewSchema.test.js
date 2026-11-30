'use strict';

const pool = require('../../src/db/db');
const { assertTestDatabase } = require('../helpers/db');

const INSTANT = 'datetime(3)';
const ACTOR = "enum('justin','bourne')";
const projectId = { name: 'project_id', type: 'int unsigned', nullable: false };
const id = { name: 'id', type: 'int unsigned', nullable: false };

const TABLES = {
    project_overview: [
        projectId,
        { name: 'purpose', type: 'text', nullable: false },
        { name: 'updated_at', type: INSTANT, nullable: false },
        { name: 'updated_by', type: ACTOR, nullable: false },
    ],
    project_blockers: [
        id,
        projectId,
        { name: 'title', type: 'varchar(80)', nullable: false },
        { name: 'detail', type: 'text', nullable: true },
        { name: 'created_at', type: INSTANT, nullable: false },
        { name: 'created_by', type: ACTOR, nullable: false },
        { name: 'updated_at', type: INSTANT, nullable: false },
        { name: 'cleared_at', type: INSTANT, nullable: true },
        { name: 'cleared_by', type: ACTOR, nullable: true },
    ],
    project_notes: [
        id,
        projectId,
        { name: 'text', type: 'mediumtext', nullable: false },
        { name: 'created_at', type: INSTANT, nullable: false },
        { name: 'updated_at', type: INSTANT, nullable: false },
        { name: 'updated_by', type: ACTOR, nullable: false },
    ],
    project_changes: [
        id,
        projectId,
        {
            name: 'kind',
            type: "enum('todo_done','todo_added','blocker_added','blocker_cleared','note_saved','posted')",
            nullable: false,
        },
        { name: 'text', type: 'varchar(300)', nullable: false },
        { name: 'actor', type: ACTOR, nullable: false },
        { name: 'source', type: 'varchar(40)', nullable: false, default: 'planapp' },
        { name: 'created_at', type: INSTANT, nullable: false },
    ],
};

const KEYS = {
    project_overview: [{ unique: true, columns: ['project_id'] }],
    project_blockers: [{ unique: false, columns: ['project_id', 'cleared_at'] }],
    project_notes: [{ unique: false, columns: ['project_id', 'updated_at'] }],
    project_changes: [{ unique: false, columns: ['project_id', 'created_at'] }],
};

const query = async (sql, params) => (await pool.query(sql, params))[0];

const columnsOf = (table) =>
    query(
        `SELECT COLUMN_NAME AS name, COLUMN_TYPE AS type, IS_NULLABLE AS nullable, COLUMN_DEFAULT AS dflt
           FROM information_schema.COLUMNS
          WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?
          ORDER BY ORDINAL_POSITION`,
        [table]
    );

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
        byName[r.name] = byName[r.name] || { unique: !r.nonUnique, columns: [] };
        byName[r.name].columns.push(r.col);
    });
    return Object.values(byName);
};

describe('project overview schema on the test database', () => {
    beforeAll(() => assertTestDatabase());
    afterAll(() => pool.end());

    describe.each(Object.entries(TABLES))('%s', (table, expected) => {
        it('has exactly the named columns with their types and nullability', async () => {
            const cols = await columnsOf(table);
            expect(cols.map((c) => c.name).sort()).toEqual(expected.map((c) => c.name).sort());
            expected.forEach((want) => {
                const got = cols.find((c) => c.name === want.name);
                expect({ name: got.name, type: got.type, nullable: got.nullable === 'YES' }).toEqual({
                    name: want.name,
                    type: want.type,
                    nullable: want.nullable,
                });
                if (want.default) expect(got.dflt).toBe(want.default);
            });
        });

        it('cascades from projects on project_id', async () => {
            const fks = await query(
                `SELECT k.COLUMN_NAME AS col, k.REFERENCED_TABLE_NAME AS ref, r.DELETE_RULE AS rule
                   FROM information_schema.KEY_COLUMN_USAGE k
                   JOIN information_schema.REFERENTIAL_CONSTRAINTS r
                     ON r.CONSTRAINT_SCHEMA = k.TABLE_SCHEMA AND r.CONSTRAINT_NAME = k.CONSTRAINT_NAME
                  WHERE k.TABLE_SCHEMA = DATABASE() AND k.TABLE_NAME = ? AND k.REFERENCED_TABLE_NAME IS NOT NULL`,
                [table]
            );
            expect(fks.map((f) => ({ col: f.col, ref: f.ref, rule: f.rule }))).toEqual([
                { col: 'project_id', ref: 'projects', rule: 'CASCADE' },
            ]);
        });

        it('has its keys', async () => {
            const idx = await indexesOf(table);
            KEYS[table].forEach((key) => expect(idx).toContainEqual(key));
        });
    });

    it('keys project_overview by project_id', async () => {
        const [pk] = await query(
            `SELECT COLUMN_NAME AS col FROM information_schema.KEY_COLUMN_USAGE
              WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'project_overview' AND CONSTRAINT_NAME = 'PRIMARY'`
        );
        expect(pk.col).toBe('project_id');
    });

    it('defaults a change source to planapp and removes children with the project', async () => {
        const conn = await pool.getConnection();
        try {
            await conn.beginTransaction();
            const [u] = await conn.query(
                "INSERT INTO users (name, email, password) VALUES ('t', CONCAT('ovw-', UUID(), '@x.test'), 'x')"
            );
            const [p] = await conn.query("INSERT INTO projects (owner_id, title) VALUES (?, 'p')", [u.insertId]);
            await conn.query(
                `INSERT INTO project_changes (project_id, kind, text, actor, created_at)
                 VALUES (?, 'posted', 'hi', 'justin', UTC_TIMESTAMP(3))`,
                [p.insertId]
            );
            const [rows] = await conn.query('SELECT source FROM project_changes WHERE project_id = ?', [p.insertId]);
            expect(rows[0].source).toBe('planapp');
            await conn.query('DELETE FROM projects WHERE id = ?', [p.insertId]);
            const [left] = await conn.query('SELECT 1 FROM project_changes WHERE project_id = ?', [p.insertId]);
            expect(left).toHaveLength(0);
        } finally {
            await conn.rollback();
            conn.release();
        }
    });
});
