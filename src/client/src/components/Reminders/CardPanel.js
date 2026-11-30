import React, { useState } from 'react';

import { cardWaited } from '../../lib/waitingLabels';
import ItemPanel from './ItemPanel';
import LaterChoices from './LaterChoices';
import '../Styling/Waiting.css';

// A waiting card. The hook actions reject with an error that is shown here.
export default function CardPanel({ card, now, onDone, onReply, onLater, onClose }) {
    const [mode, setMode] = useState('actions');
    const [text, setText] = useState('');
    const [error, setError] = useState(null);

    const run = async (call) => {
        try {
            await call();
            onClose();
        } catch (err) {
            setError(err.message);
        }
    };

    return (
        <ItemPanel title={card.title} onClose={onClose}>
            {card.body && <p className="waiting-line">{card.body}</p>}
            {card.area && <p className="waiting-line">{`Area: ${card.area}`}</p>}
            <p className="waiting-line">{`Since ${cardWaited(card.createdAt, now)}`}</p>
            {card.link && <a className="waiting-link" href={card.link} target="_blank" rel="noreferrer">Open link</a>}
            {error && <p role="alert" className="places-error">{error}</p>}

            {mode === 'actions' && (
                <div className="item-panel-actions">
                    <button type="button" className="neon-button waiting-done" onClick={() => run(() => onDone(card.id))}>Done</button>
                    <button type="button" className="neon-button" onClick={() => setMode('reply')}>Reply</button>
                    <button type="button" className="neon-button" onClick={() => setMode('later')}>Later</button>
                </div>
            )}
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
            {mode === 'later' && <LaterChoices now={now} onPick={(until) => run(() => onLater(card.id, until))} />}
        </ItemPanel>
    );
}
