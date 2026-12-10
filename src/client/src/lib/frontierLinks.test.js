import { frontierSequenceOf, linkedTodos } from './frontierLinks';

const state = {
    sequences: {
        1: { id: 1, title: 'Plain', isFrontier: false },
        2: { id: 2, title: 'Frontier', isFrontier: true },
    },
    todos: {
        10: { id: 10, text: 'unlinked', frontierPosition: null },
        11: { id: 11, text: 'second', frontierPosition: 1 },
        12: { id: 12, text: 'first', frontierPosition: 0 },
        13: { id: 13, text: 'no field' },
    },
};

describe('frontierSequenceOf', () => {
    test('returns the sequence flagged isFrontier', () => {
        expect(frontierSequenceOf(state)).toBe(state.sequences[2]);
    });

    test('returns undefined when no sequence is the Frontier', () => {
        expect(frontierSequenceOf({ sequences: { 1: state.sequences[1] }, todos: {} })).toBeUndefined();
    });
});

describe('linkedTodos', () => {
    test('lists linked to-dos ordered by frontierPosition, skipping unlinked ones', () => {
        expect(linkedTodos(state).map((todo) => todo.id)).toEqual([12, 11]);
    });
});
