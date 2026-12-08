import React, { useState } from 'react';

import { WEIGHT_TAGS, cardWaited } from '../../lib/waitingLabels';
import LaterChoices from './LaterChoices';
import TagPicker from './TagPicker';
import '../Styling/Reminders.css';
import '../Styling/Waiting.css';

// A waiting card answered in place. The hook actions reject with an error that is shown here.
export default function WaitingCard({ card, now, allTags = [], onDone, onReply, onLater, onTag, onUntag }) {
    const [mode, setMode] = useState('actions');
    const [text, setText] = useState('');
    const [error, setError] = useState(null);

    const isJustin = card.owner === 'justin';

    const run = async (call) => {
        try {
            await call();
            setMode('actions');
            setError(null);
        } catch (err) {
            setError(err.message);
        }
    };

    return (
        <li className="waiting-row waiting-row--card">
            <span className="waiting-title">{card.title}</span>
            <span className="waiting-owner">{isJustin ? 'Justin' : 'Bourne'}</span>
            {card.body && <span className="waiting-line waiting-body">{card.body}</span>}
            <span className="waiting-meta">
                {!isJustin && <span className={`waiting-weight--${card.weight}`}>{WEIGHT_TAGS[card.weight]}</span>}
                {isJustin && card.dueDate && <span className="waiting-line">{[card.dueDate, card.dueTime].filter(Boolean).join(' ')}</span>}
                <span className="waiting-line">{`Waited ${cardWaited(card.createdAt, now)}`}</span>
                {card.link && <a className="waiting-link" href={card.link} target="_blank" rel="noreferrer">Open</a>}
            </span>
            {isJustin && (
                <div className="reminder-tags">
                    {(card.tags ?? []).map((tag) => (
                        <span key={tag.id} className="reminder-tag-pill">
                            {tag.name}
                            <button type="button" className="reminder-tag-remove" aria-label={`Remove tag ${tag.name}`} onClick={() => run(() => onUntag(card.id, tag.id))}>x</button>
                        </span>
                    ))}
                    <button type="button" className="neon-button reminder-tag-add" onClick={() => setMode('tag')}>+ Tag</button>
                </div>
            )}
            {error && <p role="alert" className="places-error">{error}</p>}
            <div className="item-panel-actions">
                <button type="button" className="neon-button waiting-done" onClick={() => run(() => onDone(card.id))}>Done</button>
                {!isJustin && <button type="button" className="neon-button" onClick={() => setMode('reply')}>Reply</button>}
                <button type="button" className="neon-button" onClick={() => setMode('later')}>Later</button>
            </div>
            {mode === 'reply' && (
                <div className="item-panel-actions">
                    <label>
                        Your reply
                        <textarea className="place-input" value={text} onChange={(event) => setText(event.target.value)} />
                    </label>
                    <button
                        type="button"
                        className="neon-button waiting-done"
                        disabled={text.trim() === ''}
                        onClick={() => run(() => onReply(card.id, text.trim()))}
                    >
                        Add to tray
                    </button>
                </div>
            )}
            {mode === 'tag' && <TagPicker tags={allTags} onPick={(name) => run(() => onTag(card.id, name))} onCancel={() => setMode('actions')} />}
            {mode === 'later' && <LaterChoices now={now} onPick={(until) => run(() => onLater(card.id, until))} />}
        </li>
    );
}
