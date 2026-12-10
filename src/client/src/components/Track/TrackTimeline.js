import React from 'react';
import { useDroppable } from '@dnd-kit/core';

import { dayMarks, nowPercent, trackBar, trackRange, weekMarks } from '../../lib/trackTimeline';
import { TRACK_DROP_ID } from '../../lib/trackDeadline';
import '../Styling/Chores.css';
import '../Styling/Track.css';

const percent = (value) => `${value}%`;

const barClass = (bar) =>
    [
        'chore-timeline-bar',
        'track-bar',
        bar.cutStart && 'chore-timeline-bar--cut-start',
        bar.cutEnd && 'chore-timeline-bar--cut-end',
    ].filter(Boolean).join(' ');

export default function TrackTimeline({ items, today, onDone, onChangeDeadline, onRemove }) {
    const { isOver, setNodeRef } = useDroppable({ id: TRACK_DROP_ID });
    const range = trackRange(today, items);
    const now = nowPercent(range, today);
    const className = isOver ? 'chore-timeline track-timeline track-timeline--over' : 'chore-timeline track-timeline';

    return (
        <section className={className} aria-label="Track" ref={setNodeRef}>
            <h2 className="track-heading">Track</h2>
            {items.length === 0 ? (
                <p className="chore-timeline-empty">Drag a to-do here to give it a deadline</p>
            ) : (
                <div className="chore-timeline-scroll">
                    <div className="chore-timeline-track">
                        <div className="chore-timeline-head">
                            <span className="chore-timeline-now-tag" style={{ left: percent(now) }}>NOW</span>
                            <div className="chore-timeline-dates">
                                {weekMarks(range).map((mark) => (
                                    <span key={mark.key} className="chore-timeline-week" style={{ left: percent(mark.left) }}>
                                        {mark.label}
                                    </span>
                                ))}
                            </div>
                        </div>
                        <div className="chore-timeline-grid">
                            {dayMarks(range).map((mark) => (
                                <span
                                    key={mark.key}
                                    className={mark.isWeekStart ? 'chore-timeline-day chore-timeline-day--week' : 'chore-timeline-day'}
                                    style={{ left: percent(mark.left) }}
                                />
                            ))}
                            <div className="chore-timeline-now" style={{ left: percent(now) }} />
                        </div>
                        {items.map((item) => {
                            const bar = trackBar(item, range);

                            return (
                                <div key={item.id} className="track-row">
                                    <span className="chore-timeline-label" title={item.text}>{item.text}</span>
                                    <span className="chore-timeline-lane">
                                        <span
                                            className={barClass(bar)}
                                            style={{ left: percent(bar.left), width: percent(bar.width), background: item.projectColor }}
                                        />
                                    </span>
                                </div>
                            );
                        })}
                    </div>
                </div>
            )}
            {items.length > 0 && (
                <ul className="track-list">
                    {items.map((item) => (
                        <li key={item.id} className="track-list-item" style={{ borderLeftColor: item.projectColor }}>
                            <div className="track-list-text">
                                <span className="track-list-title">{item.text}</span>
                                <span className="track-list-meta">
                                    <span className="track-row-project" style={{ color: item.projectColor }}>{item.projectTitle}</span>
                                    <span className="track-row-due">Due {item.dueDate}</span>
                                </span>
                            </div>
                            <div className="track-list-actions">
                                <button type="button" onClick={() => onDone(item)}>Done</button>
                                <button type="button" onClick={() => onChangeDeadline(item)}>Change deadline</button>
                                <button type="button" onClick={() => onRemove(item)}>Remove</button>
                            </div>
                        </li>
                    ))}
                </ul>
            )}
        </section>
    );
}
