import { sortByPosition } from './graph';

/** The project's built-in Frontier sequence, or undefined before it loads. */
export const frontierSequenceOf = (state) =>
    Object.values(state.sequences).find((sequence) => sequence.isFrontier);

/** To-dos linked into the Frontier, in Frontier order. */
export const linkedTodos = (state) =>
    sortByPosition(
        Object.values(state.todos)
            .filter((todo) => todo.frontierPosition != null)
            .map((todo) => ({ ...todo, position: todo.frontierPosition }))
    ).map(({ position, ...todo }) => todo);
