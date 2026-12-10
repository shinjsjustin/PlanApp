'use strict';

const pool = require('../../src/db/db');
const { assertTestDatabase } = require('../helpers/db');

const columnOf = async (table, name) => {
    const [rows] = await pool.query(
        `SELECT COLUMN_TYPE AS type, IS_NULLABLE AS nullable, COLUMN_DEFAULT AS dflt
           FROM information_schema.COLUMNS
          WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
        [table, name]
    );
    return rows[0];
};

describe('frontier schema on the test database', () => {
    beforeAll(() => assertTestDatabase());
    afterAll(() => pool.end());

    it('adds a nullable sequences.is_frontier tinyint defaulting to NULL', async () => {
        const col = await columnOf('sequences', 'is_frontier');
        expect(col).toMatchObject({ type: 'tinyint(1)', nullable: 'YES', dflt: null });
    });

    it('adds a nullable todos.frontier_position int defaulting to NULL', async () => {
        const col = await columnOf('todos', 'frontier_position');
        expect(col).toMatchObject({ type: 'int', nullable: 'YES', dflt: null });
    });

    describe('one frontier per project', () => {
        let conn;
        let projectId;
        let layerId;

        const insertSequence = (project, isFrontier) =>
            conn.query(
                `INSERT INTO sequences (project_id, layer_id, title, position, is_frontier)
                 VALUES (?, ?, 's', 0, ?)`,
                [project, layerId, isFrontier]
            );

        beforeEach(async () => {
            conn = await pool.getConnection();
            await conn.beginTransaction();
            const [u] = await conn.query(
                "INSERT INTO users (name, email, password) VALUES ('t', CONCAT('fr-', UUID(), '@x.test'), 'x')"
            );
            const [p] = await conn.query("INSERT INTO projects (owner_id, title) VALUES (?, 'p')", [u.insertId]);
            projectId = p.insertId;
            const [l] = await conn.query('INSERT INTO layers (project_id, position) VALUES (?, 0)', [projectId]);
            layerId = l.insertId;
        });

        afterEach(async () => {
            await conn.rollback();
            conn.release();
        });

        it('rejects a second is_frontier=1 sequence in the same project', async () => {
            await insertSequence(projectId, 1);
            await expect(insertSequence(projectId, 1)).rejects.toMatchObject({ code: 'ER_DUP_ENTRY' });
        });

        it('allows any number of NULL is_frontier sequences', async () => {
            await insertSequence(projectId, null);
            await insertSequence(projectId, null);
            await insertSequence(projectId, 1);
            const [rows] = await conn.query('SELECT COUNT(*) AS n FROM sequences WHERE project_id = ?', [projectId]);
            expect(rows[0].n).toBe(3);
        });
    });
});
