import React from 'react';

import { TODO_STATUS } from '../../lib/graph';
import { frontierTodos } from '../../lib/projectTabs';

const FrontierTodosCard = ({ state, sequenceId, onComplete }) => {
    const rows = frontierTodos(state, sequenceId);

    return (
        <section className="overview-card overview-card--frontier" aria-label="Frontier to-do's">
            <h3 className="overview-card-heading">
                <span>Frontier to-do's</span>
                <span>{rows.length} open</span>
            </h3>
            {rows.length === 0 ? (
                <p className="overview-empty">No Frontier list yet</p>
            ) : (
                <ul className="overview-blocker-list">
                    {rows.map(({ todo, layerTitle }) => (
                        <li key={todo.id} className="overview-blocker">
                            <button
                                type="button"
                                className="overview-ring-check"
                                aria-label={`Mark done: ${todo.text}`}
                                onClick={() => onComplete(todo.id, TODO_STATUS.complete)}
                            />
                            <span className="overview-blocker-text">
                                <span className="overview-blocker-title">{todo.text}</span>
                                <span className="overview-blocker-meta">Layer: {layerTitle}</span>
                            </span>
                        </li>
                    ))}
                </ul>
            )}
        </section>
    );
};

export default FrontierTodosCard;
