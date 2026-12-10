'use strict';

const pool = require('../../src/db/db');
const { assertTestDatabase } = require('../helpers/db');

const columnOf = async (name) => {
    const [rows] = await pool.query(
        `SELECT COLUMN_TYPE AS type, IS_NULLABLE AS nullable, COLUMN_DEFAULT AS dflt
           FROM information_schema.COLUMNS
          WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'waiting_cards' AND COLUMN_NAME = ?`,
        [name]
    );
    return rows[0];
};

describe('track schema on the test database', () => {
    beforeAll(() => assertTestDatabase());
    afterAll(() => pool.end());

    it('adds a nullable waiting_cards.source_todo_id int unsigned defaulting to NULL', async () => {
        expect(await columnOf('source_todo_id')).toMatchObject({ type: 'int unsigned', nullable: 'YES', dflt: null });
    });

    it('adds a nullable waiting_cards.tracked_at datetime(3) defaulting to NULL', async () => {
        expect(await columnOf('tracked_at')).toMatchObject({ type: 'datetime(3)', nullable: 'YES', dflt: null });
    });

    describe('cascade from the to-do', () => {
        let conn;
        let userId;
        let todoId;

        const insertCard = (externalId, sourceTodoId) =>
            conn.query(
                `INSERT INTO waiting_cards (owner_id, external_id, title, weight, status, card_owner, source_todo_id, created_at, updated_at, updated_by)
                 VALUES (?, ?, 'Track', 'week', 'open', 'justin', ?, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3), 'justin')`,
                [userId, externalId, sourceTodoId]
            );
        const cardCount = async () => {
            const [rows] = await conn.query('SELECT COUNT(*) AS n FROM waiting_cards WHERE owner_id = ?', [userId]);
            return Number(rows[0].n);
        };

        beforeEach(async () => {
            conn = await pool.getConnection();
            await conn.beginTransaction();
            const [u] = await conn.query(
                "INSERT INTO users (name, email, password) VALUES ('t', CONCAT('tr-', UUID(), '@x.test'), 'x')"
            );
            userId = u.insertId;
            const [p] = await conn.query("INSERT INTO projects (owner_id, title) VALUES (?, 'p')", [userId]);
            const [l] = await conn.query('INSERT INTO layers (project_id, position) VALUES (?, 0)', [p.insertId]);
            const [s] = await conn.query(
                "INSERT INTO sequences (project_id, layer_id, title, position) VALUES (?, ?, 's', 0)",
                [p.insertId, l.insertId]
            );
            const [t] = await conn.query(
                "INSERT INTO todos (project_id, sequence_id, text, position) VALUES (?, ?, 'do it', 0)",
                [p.insertId, s.insertId]
            );
            todoId = t.insertId;
        });

        afterEach(async () => {
            await conn.rollback();
            conn.release();
        });

        it('deletes the card whose source_todo_id points at a deleted to-do', async () => {
            await insertCard('t1', todoId);
            await insertCard('other', null);
            await conn.query('DELETE FROM todos WHERE id = ?', [todoId]);
            expect(await cardCount()).toBe(1);
        });

        it('rejects a card pointing at a to-do that does not exist', async () => {
            await expect(insertCard('t1', 999999999)).rejects.toMatchObject({ code: 'ER_NO_REFERENCED_ROW_2' });
        });
    });
});
