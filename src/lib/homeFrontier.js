'use strict';

const COMPLETE = 'complete';

const byPosition = (a, b) => a.position - b.position || a.id - b.id;
const byFrontierPosition = (a, b) => a.frontier_position - b.frontier_position || a.id - b.id;

const toFrontierTodo = (row, linked) => ({ id: row.id, text: row.text, status: row.status, linked });

/**
 * A project's Frontier as its home card shows it, in the order of the project
 * page: its own open to-dos, then those linked in from other sequences, then its
 * own complete ones. A link files no copy, so a to-do of the Frontier's own is
 * never listed again as linked.
 */
const frontierOf = (frontierRow, todoRows) => {
    if (!frontierRow) return null;

    const own = todoRows.filter((row) => row.sequence_id === frontierRow.id).toSorted(byPosition);
    const linked = todoRows
        .filter((row) => row.sequence_id !== frontierRow.id && row.frontier_position !== null)
        .toSorted(byFrontierPosition);

    return {
        id: frontierRow.id,
        todos: [
            ...own.filter((row) => row.status !== COMPLETE).map((row) => toFrontierTodo(row, false)),
            ...linked.map((row) => toFrontierTodo(row, true)),
            ...own.filter((row) => row.status === COMPLETE).map((row) => toFrontierTodo(row, false)),
        ],
    };
};

module.exports = { frontierOf };
