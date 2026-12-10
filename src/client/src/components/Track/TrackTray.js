import React from 'react';
import { useDraggable } from '@dnd-kit/core';

import { groupTray } from '../../lib/trackTimeline';
import { trayDragId } from '../../lib/trackDeadline';
import '../Styling/Track.css';

function TrayEntry({ entry, color, onTrack }) {
    const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: trayDragId(entry.todoId) });

    return (
        <li
            ref={setNodeRef}
            className={isDragging ? 'track-tray-entry track-tray-entry--dragging' : 'track-tray-entry'}
            style={{ borderLeftColor: color }}
        >
            <span className="track-tray-text" {...attributes} {...listeners}>{entry.text}</span>
            <button type="button" onClick={() => onTrack(entry)}>Track</button>
        </li>
    );
}

export default function TrackTray({ tray, onTrack }) {
    const groups = groupTray(tray);

    return (
        <section className="track-tray" aria-label="Tray">
            <h2 className="track-heading">Tray</h2>
            {groups.length === 0 && <p className="chore-timeline-empty">Nothing waiting to be tracked</p>}
            {groups.map((group) => (
                <div key={group.projectId} className="track-tray-group">
                    <h3 className="track-tray-project" style={{ color: group.projectColor }}>{group.projectTitle}</h3>
                    <ul className="track-tray-list">
                        {group.entries.map((entry) => (
                            <TrayEntry key={entry.todoId} entry={entry} color={group.projectColor} onTrack={onTrack} />
                        ))}
                    </ul>
                </div>
            ))}
        </section>
    );
}
