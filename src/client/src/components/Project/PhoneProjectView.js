import React, { useEffect, useRef, useState } from 'react';

import { useProjectContext } from '../../state/ProjectContext';
import useSwipe from '../../hooks/useSwipe';
import { sortByPosition } from '../../lib/graph';
import { linkedTodos } from '../../lib/frontierLinks';
import { readLastSequence, writeLastSequence } from '../../lib/lastSequence';
import { buildSequenceGrid, initialSequenceId, layerNeighbours, stepSequence } from '../../lib/phoneSequences';
import PhoneSequenceEditor from './PhoneSequenceEditor';
import PhoneTodoRow from './PhoneTodoRow';
import PhoneUnorganizedView from './PhoneUnorganizedView';
import TodoComposer from './TodoComposer';
import '../Styling/ProjectPhone.css';

const LayerArrow = ({ direction, glyph, neighbour, isLocked, onSelect }) => (
    <button
        type="button"
        className={`phone-layer-arrow phone-layer-arrow--${direction}`}
        disabled={!neighbour || isLocked}
        aria-label={neighbour ? `Layer ${direction === 'up' ? 'above' : 'below'}: ${neighbour.layer.title}` : `No layer ${direction === 'up' ? 'above' : 'below'}`}
        onClick={() => onSelect(neighbour.sequences[0].id)}
    >
        {glyph}
        {neighbour && <span className="phone-layer-arrow-name">{neighbour.layer.title}</span>}
    </button>
);

// requestedSequenceId comes from ?sequence= (e.g. a calendar link); it wins over
// the remembered sequence when it is in this project.
const PhoneProjectView = ({ requestedSequenceId = null }) => {
    const { state } = useProjectContext();
    const projectId = state.project.id;
    const grid = buildSequenceGrid(Object.values(state.layers), Object.values(state.sequences));
    const [storedId, setStoredId] = useState(() => {
        const isRequestedInGrid = grid.some((r) => r.sequences.some((s) => s.id === requestedSequenceId));
        return isRequestedInGrid ? requestedSequenceId : initialSequenceId(grid, readLastSequence(projectId));
    });
    // The stored sequence may be gone after a graph reload; fall back to the first.
    const isStoredInGrid = grid.some((r) => r.sequences.some((s) => s.id === storedId));
    const currentId = isStoredInGrid ? storedId : initialSequenceId(grid, null);
    const [isEditing, setIsEditing] = useState(false);
    const [editingTodoId, setEditingTodoId] = useState(null);
    const [isUnorganizedOpen, setIsUnorganizedOpen] = useState(false);
    const scrollRef = useRef(null);
    // editingTodoId can outlive its to-do (deleted, or on another sequence).
    const isTodoEditorOpen = Object.values(state.todos).some(
        (t) => t.id === editingTodoId && t.sequenceId === currentId
    );
    const isLocked = isEditing || isTodoEditorOpen;

    useEffect(() => {
        if (currentId !== null) writeLastSequence(projectId, currentId);
    }, [projectId, currentId]);

    const swipeHandlers = useSwipe({
        scrollRef,
        onSwipe: (direction) => {
            if (isLocked) return;
            setStoredId(stepSequence(grid, currentId, direction));
        },
    });

    const unorganizedButton = (
        <button type="button" className="phone-unorganized-open" onClick={() => setIsUnorganizedOpen(true)}>
            Unorganized
        </button>
    );

    if (isUnorganizedOpen) return <PhoneUnorganizedView onBack={() => setIsUnorganizedOpen(false)} />;

    if (currentId === null) {
        return (
            <>
                <p className="phone-empty">No sequences yet</p>
                {unorganizedButton}
            </>
        );
    }

    const row = grid.find((r) => r.sequences.some((s) => s.id === currentId));
    const sequence = state.sequences[currentId];
    const ownTodos = sortByPosition(
        Object.values(state.todos).filter((t) => t.sequenceId === currentId)
    );
    // The Frontier also lists to-dos linked in from other sequences.
    const todos = sequence.isFrontier
        ? [...ownTodos, ...linkedTodos(state).filter((t) => t.sequenceId !== currentId)]
        : ownTodos;
    const { above, below } = layerNeighbours(grid, currentId);
    const index = row.sequences.findIndex((s) => s.id === currentId);

    return (
        <div className="phone-sequence" ref={scrollRef} {...swipeHandlers}>
            <LayerArrow direction="up" glyph="↑" neighbour={above} isLocked={isLocked} onSelect={setStoredId} />
            <div className="phone-sequence-scroll">
                <p className="phone-layer-title">{row.layer.title}</p>
                {isEditing ? (
                    <PhoneSequenceEditor sequence={sequence} onDone={() => setIsEditing(false)} />
                ) : (
                    <>
                        <h2 className="phone-sequence-title">{sequence.title}</h2>
                        {sequence.description && (
                            <p className="phone-sequence-description">{sequence.description}</p>
                        )}
                        {sequence.isBlocked && <span className="phone-blocked-badge">Blocked</span>}
                        <button type="button" className="phone-sequence-edit" onClick={() => setIsEditing(true)}>
                            Edit sequence
                        </button>
                    </>
                )}
                <p className="phone-sequence-count">{`${index + 1} of ${row.sequences.length}`}</p>
                <ul className="phone-todos">
                    {todos.map((todo) => (
                        <PhoneTodoRow
                            key={todo.id}
                            todo={todo}
                            isEditing={editingTodoId === todo.id}
                            onToggleEdit={() => setEditingTodoId(editingTodoId === todo.id ? null : todo.id)}
                        />
                    ))}
                </ul>
                <TodoComposer sequenceId={currentId} />
                {unorganizedButton}
            </div>
            <LayerArrow direction="down" glyph="↓" neighbour={below} isLocked={isLocked} onSelect={setStoredId} />
        </div>
    );
};

export default PhoneProjectView;
