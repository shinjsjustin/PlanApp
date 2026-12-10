'use strict';

const { frontierOf } = require('../../src/lib/homeFrontier');

const FRONTIER = { id: 10 };
const row = (id, over) => ({
    id,
    sequence_id: 10,
    text: `t${id}`,
    status: 'incomplete',
    position: 0,
    frontier_position: null,
    ...over,
});

describe('frontierOf', () => {
    test('gives null without a Frontier row', () => {
        expect(frontierOf(undefined, [row(1)])).toBeNull();
    });

    test('orders own open by position, then linked by frontier_position then id, then own done', () => {
        const todos = [
            row(1, { position: 0, status: 'complete' }),
            row(2, { position: 2 }),
            row(3, { sequence_id: 20, frontier_position: 1 }),
            row(4, { position: 1 }),
            row(5, { sequence_id: 20, frontier_position: 0, status: 'complete' }),
            row(6, { sequence_id: 30, frontier_position: 1 }),
            row(7, { sequence_id: 20, frontier_position: null }),
        ];

        expect(frontierOf(FRONTIER, todos)).toEqual({
            id: 10,
            todos: [
                { id: 4, text: 't4', status: 'incomplete', linked: false },
                { id: 2, text: 't2', status: 'incomplete', linked: false },
                { id: 5, text: 't5', status: 'complete', linked: true },
                { id: 3, text: 't3', status: 'incomplete', linked: true },
                { id: 6, text: 't6', status: 'incomplete', linked: true },
                { id: 1, text: 't1', status: 'complete', linked: false },
            ],
        });
    });

    test('shows a to-do once when it is both in the Frontier and linked', () => {
        const todos = [row(1, { frontier_position: 0 })];

        expect(frontierOf(FRONTIER, todos).todos.map((t) => [t.id, t.linked])).toEqual([[1, false]]);
    });

    test('does not mutate its input', () => {
        const todos = [row(2, { position: 1 }), row(1, { position: 0 })];
        frontierOf(FRONTIER, todos);

        expect(todos.map((t) => t.id)).toEqual([2, 1]);
    });
});
