'use strict';

const pool = require('../../src/db/db');
const { assertTestDatabase } = require('../helpers/db');

const INSTANT = 'datetime(3)';
const ACTOR = "enum('justin','bourne','server')";
const owner = { name: 'owner_id', type: 'int unsigned', nullable: false };
const id = { name: 'id', type: 'int unsigned', nullable: false };
const createdAt = { name: 'created_at', type: INSTANT, nullable: false };
const cardAndGateCommon = [
    id,
    owner,
    { name: 'external_id', type: 'varchar(64)', nullable: false },
    { name: 'title', type: 'varchar(150)', nullable: false },
    { name: 'area', type: 'varchar(60)', nullable: true },
    createdAt,
    { name: 'updated_at', type: INSTANT, nullable: false },
    { name: 'updated_by', type: ACTOR, nullable: false },
];

const TABLES = {
    waiting_settings: [owner, { name: 'time_zone', type: 'varchar(64)', nullable: false }],
    waiting_cards: [
        ...cardAndGateCommon.map((c) => (c.name === 'title' ? { ...c, type: 'varchar(500)' } : c)),
        { name: 'body', type: 'text', nullable: true },
        { name: 'link', type: 'varchar(500)', nullable: true },
        { name: 'weight', type: "enum('urgent','week','whenever')", nullable: false },
        { name: 'status', type: "enum('open','tray','sent','done')", nullable: false },
        { name: 'snoozed_until', type: INSTANT, nullable: true },
        { name: 'card_owner', type: "enum('justin','bourne')", nullable: false },
        { name: 'due_date', type: 'date', nullable: true },
        { name: 'due_time', type: 'time', nullable: true },
        { name: 'time_zone', type: 'varchar(64)', nullable: true },
        { name: 'alert_at', type: INSTANT, nullable: true },
        { name: 'place_id', type: 'int unsigned', nullable: true },
        { name: 'location_trigger', type: "enum('none','arrive','leave')", nullable: false },
        { name: 'closed_at', type: INSTANT, nullable: true },
        { name: 'source_reminder_id', type: 'int unsigned', nullable: true },
        { name: 'source_todo_id', type: 'int unsigned', nullable: true },
        { name: 'tracked_at', type: INSTANT, nullable: true },
    ],
    waiting_card_tags: [
        { name: 'card_id', type: 'int unsigned', nullable: false },
        { name: 'tag_id', type: 'int unsigned', nullable: false },
    ],
    waiting_push_sends: [
        id,
        { name: 'card_id', type: 'int unsigned', nullable: false },
        { name: 'kind', type: "enum('time','snooze')", nullable: false },
        { name: 'due_at', type: 'datetime', nullable: false },
        { name: 'sent_at', type: 'timestamp', nullable: false },
    ],
    waiting_gates: [
        ...cardAndGateCommon,
        { name: 'kind', type: "enum('game_plan','plan','problem_phase','content')", nullable: false },
        { name: 'ahead', type: 'text', nullable: true },
        { name: 'if_nothing', type: 'text', nullable: true },
        { name: 'min_window_hours', type: 'smallint unsigned', nullable: false },
        { name: 'opened_at', type: INSTANT, nullable: false },
        { name: 'closes_at', type: INSTANT, nullable: false },
        { name: 'status', type: "enum('open','closed')", nullable: false },
        { name: 'outcome', type: "enum('green','held','rejected','assumed')", nullable: true },
        { name: 'reason', type: 'varchar(500)', nullable: true },
        { name: 'outcome_at', type: INSTANT, nullable: true },
        { name: 'warned_at', type: INSTANT, nullable: true },
    ],
    waiting_gate_events: [
        id,
        owner,
        { name: 'gate_id', type: 'int unsigned', nullable: false },
        {
            name: 'kind',
            type: "enum('opened','edited','green','held','rejected','warning','assumed','closed')",
            nullable: false,
        },
        { name: 'reason', type: 'varchar(500)', nullable: true },
        { name: 'actor', type: ACTOR, nullable: false },
        createdAt,
    ],
    waiting_batches: [
        id,
        owner,
        { name: 'text', type: 'mediumtext', nullable: false },
        { name: 'sent_at', type: INSTANT, nullable: false },
        { name: 'sent_by', type: "enum('justin','auto')", nullable: false },
        { name: 'received_at', type: INSTANT, nullable: true },
        createdAt,
    ],
    waiting_tray_lines: [
        id,
        owner,
        { name: 'card_id', type: 'int unsigned', nullable: false },
        { name: 'kind', type: "enum('done','reply')", nullable: false },
        { name: 'line', type: 'text', nullable: false },
        { name: 'reply_text', type: 'text', nullable: true },
        { name: 'batch_id', type: 'int unsigned', nullable: true },
        createdAt,
    ],
};

const UNIQUES = {
    waiting_settings: ['owner_id'],
    waiting_cards: ['owner_id', 'external_id'],
    waiting_push_sends: ['card_id', 'kind', 'due_at'],
    waiting_gates: ['owner_id', 'external_id'],
};

const MORE_UNIQUES = [['waiting_cards', ['source_reminder_id']]];

const SOURCE_TODO_INDEX = ['source_todo_id'];

const SWEEP_INDEXES = {
    waiting_gates: ['status', 'closes_at'],
    waiting_tray_lines: ['owner_id', 'batch_id'],
};

const FKS = {
    waiting_settings: [{ col: 'owner_id', ref: 'users', rule: 'CASCADE' }],
    waiting_cards: [
        { col: 'owner_id', ref: 'users', rule: 'CASCADE' },
        { col: 'place_id', ref: 'places', rule: 'SET NULL' },
        { col: 'source_todo_id', ref: 'todos', rule: 'CASCADE' },
    ],
    waiting_card_tags: [
        { col: 'card_id', ref: 'waiting_cards', rule: 'CASCADE' },
        { col: 'tag_id', ref: 'reminder_tags', rule: 'CASCADE' },
    ],
    waiting_push_sends: [{ col: 'card_id', ref: 'waiting_cards', rule: 'CASCADE' }],
    waiting_gates: [{ col: 'owner_id', ref: 'users', rule: 'CASCADE' }],
    waiting_gate_events: [
        { col: 'gate_id', ref: 'waiting_gates', rule: 'CASCADE' },
        { col: 'owner_id', ref: 'users', rule: 'CASCADE' },
    ],
    waiting_batches: [{ col: 'owner_id', ref: 'users', rule: 'CASCADE' }],
    waiting_tray_lines: [
        { col: 'batch_id', ref: 'waiting_batches', rule: 'CASCADE' },
        { col: 'card_id', ref: 'waiting_cards', rule: 'CASCADE' },
        { col: 'owner_id', ref: 'users', rule: 'CASCADE' },
    ],
};

const query = async (sql, params) => (await pool.query(sql, params))[0];

const columnsOf = (table) =>
    query(
        `SELECT COLUMN_NAME AS name, COLUMN_TYPE AS type, IS_NULLABLE AS nullable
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

describe('waiting schema on the test database', () => {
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

    it.each(Object.entries(UNIQUES))('%s has its unique key', async (table, columns) => {
        expect(await indexesOf(table)).toContainEqual({ unique: true, columns });
    });

    it.each(MORE_UNIQUES)('%s has its unique key on %j', async (table, columns) => {
        expect(await indexesOf(table)).toContainEqual({ unique: true, columns });
    });

    it('indexes waiting_cards.source_todo_id without making it unique', async () => {
        expect(await indexesOf('waiting_cards')).toContainEqual({ unique: false, columns: SOURCE_TODO_INDEX });
    });

    it('keeps one tag link per card and tag', async () => {
        expect(await indexesOf('waiting_card_tags')).toContainEqual({ unique: true, columns: ['card_id', 'tag_id'] });
    });

    it.each(Object.entries(SWEEP_INDEXES))('%s has its sweep index', async (table, columns) => {
        expect(await indexesOf(table)).toContainEqual({ unique: false, columns });
    });

    it('rejects a second card with the same external_id for one owner', async () => {
        const conn = await pool.getConnection();
        try {
            await conn.beginTransaction();
            const [u] = await conn.query(
                "INSERT INTO users (name, email, password) VALUES ('t', CONCAT('waiting-', UUID(), '@x.test'), 'x')"
            );
            const insert = () =>
                conn.query(
                    `INSERT INTO waiting_cards (owner_id, external_id, title, weight, status, created_at, updated_at, updated_by)
                     VALUES (?, 'c1', 'Reply', 'week', 'open', UTC_TIMESTAMP(3), UTC_TIMESTAMP(3), 'bourne')`,
                    [u.insertId]
                );
            await insert();
            await expect(insert()).rejects.toMatchObject({ code: 'ER_DUP_ENTRY' });
        } finally {
            await conn.rollback();
            conn.release();
        }
    });

    it('deletes a card, its tray lines and a gate with its events when the owner goes', async () => {
        const conn = await pool.getConnection();
        try {
            await conn.beginTransaction();
            const [u] = await conn.query(
                "INSERT INTO users (name, email, password) VALUES ('t', CONCAT('waiting-', UUID(), '@x.test'), 'x')"
            );
            const [c] = await conn.query(
                `INSERT INTO waiting_cards (owner_id, external_id, title, weight, status, created_at, updated_at, updated_by)
                 VALUES (?, 'c1', 'Reply', 'week', 'tray', UTC_TIMESTAMP(3), UTC_TIMESTAMP(3), 'bourne')`,
                [u.insertId]
            );
            await conn.query(
                `INSERT INTO waiting_tray_lines (owner_id, card_id, kind, line) VALUES (?, ?, 'done', 'Did it')`,
                [u.insertId, c.insertId]
            );
            const [g] = await conn.query(
                `INSERT INTO waiting_gates (owner_id, external_id, title, kind, min_window_hours, opened_at, closes_at, status, created_at, updated_at, updated_by)
                 VALUES (?, 'g1', 'Plan', 'plan', 4, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3), 'open', UTC_TIMESTAMP(3), UTC_TIMESTAMP(3), 'server')`,
                [u.insertId]
            );
            await conn.query(
                `INSERT INTO waiting_gate_events (owner_id, gate_id, kind, actor) VALUES (?, ?, 'opened', 'server')`,
                [u.insertId, g.insertId]
            );
            await conn.query('DELETE FROM waiting_cards WHERE id = ?', [c.insertId]);
            const [lines] = await conn.query('SELECT id FROM waiting_tray_lines WHERE owner_id = ?', [u.insertId]);
            expect(lines).toHaveLength(0);
            await conn.query('DELETE FROM waiting_gates WHERE id = ?', [g.insertId]);
            const [events] = await conn.query('SELECT id FROM waiting_gate_events WHERE owner_id = ?', [u.insertId]);
            expect(events).toHaveLength(0);
        } finally {
            await conn.rollback();
            conn.release();
        }
    });

    it('removes every waiting row when the owner is deleted, sent lines and batches included', async () => {
        const conn = await pool.getConnection();
        try {
            await conn.beginTransaction();
            const [u] = await conn.query(
                "INSERT INTO users (name, email, password) VALUES ('t', CONCAT('waiting-', UUID(), '@x.test'), 'x')"
            );
            const [c] = await conn.query(
                `INSERT INTO waiting_cards (owner_id, external_id, title, weight, status, created_at, updated_at, updated_by)
                 VALUES (?, 'c1', 'Reply', 'week', 'sent', UTC_TIMESTAMP(3), UTC_TIMESTAMP(3), 'bourne')`,
                [u.insertId]
            );
            const [b] = await conn.query(
                `INSERT INTO waiting_batches (owner_id, text, sent_at, sent_by) VALUES (?, 'Sent', UTC_TIMESTAMP(3), 'justin')`,
                [u.insertId]
            );
            await conn.query(
                `INSERT INTO waiting_tray_lines (owner_id, card_id, kind, line, batch_id) VALUES (?, ?, 'reply', 'Hi', ?)`,
                [u.insertId, c.insertId, b.insertId]
            );
            await conn.query('DELETE FROM users WHERE id = ?', [u.insertId]);
            const [left] = await conn.query(
                `SELECT (SELECT COUNT(*) FROM waiting_cards WHERE owner_id = ?)
                      + (SELECT COUNT(*) FROM waiting_batches WHERE owner_id = ?)
                      + (SELECT COUNT(*) FROM waiting_tray_lines WHERE owner_id = ?) AS n`,
                [u.insertId, u.insertId, u.insertId]
            );
            expect(Number(left[0].n)).toBe(0);
        } finally {
            await conn.rollback();
            conn.release();
        }
    });
});
