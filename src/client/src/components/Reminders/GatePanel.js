import React, { useState } from 'react';

import { closeLabel, countdown } from '../../lib/waitingLabels';
import ItemPanel from './ItemPanel';
import '../Styling/Waiting.css';

const CLOSED_STATUS = 409;
const CLOSED_MESSAGE = 'This gate has closed.';

const timeOf = (instant, timeZone) =>
    new Intl.DateTimeFormat('en-US', { timeZone, hour: 'numeric', minute: '2-digit' })
        .format(new Date(instant))
        .replace(/\s/g, ' ');

// A gate Justin answers. press rejects with an ApiError that is shown here.
export default function GatePanel({ gate, now, timeZone, onPress, onClosed, onClose }) {
    const [isRejecting, setIsRejecting] = useState(false);
    const [reason, setReason] = useState('');
    const [error, setError] = useState(null);

    const run = async (choice, text, shouldClose) => {
        try {
            await onPress(gate.id, choice, text);
            setError(null);
            if (shouldClose) onClose();
        } catch (err) {
            if (err.status === CLOSED_STATUS) {
                setError(CLOSED_MESSAGE);
                onClosed();
            } else {
                setError(err.message);
            }
        }
    };

    return (
        <ItemPanel title={gate.title} onClose={onClose}>
            <div className="gate-header">
                <span>{closeLabel(gate.closesAt, now, timeZone)}</span>
                <span className="gate-countdown">{countdown(gate.closesAt, now)}</span>
            </div>
            {gate.outcome === 'held' && <p className="waiting-held">Held</p>}
            <h3 className="gate-subheading">What goes ahead</h3>
            <p className="waiting-line">{gate.ahead}</p>
            <h3 className="gate-subheading">If you do nothing</h3>
            <p className="waiting-line">{gate.ifNothing}</p>
            <p className="waiting-line">{`It goes ahead at ${timeOf(gate.closesAt, timeZone)}.`}</p>
            {error && <p role="alert" className="places-error">{error}</p>}

            {!isRejecting && (
                <div className="gate-buttons">
                    <button type="button" className="neon-button gate-button waiting-done" onClick={() => run('green', undefined, true)}>Green</button>
                    <button type="button" className="neon-button gate-button gate-button--hold" onClick={() => run('hold', undefined, false)}>Hold</button>
                    <button type="button" className="neon-button gate-button waiting-danger" onClick={() => setIsRejecting(true)}>Reject</button>
                </div>
            )}
            {isRejecting && (
                <div className="gate-buttons">
                    <label>
                        Why?
                        <textarea className="place-input" value={reason} onChange={(event) => setReason(event.target.value)} />
                    </label>
                    <button
                        type="button"
                        className="neon-button gate-button waiting-danger"
                        disabled={reason.trim() === ''}
                        onClick={() => run('reject', reason.trim(), true)}
                    >
                        Reject
                    </button>
                </div>
            )}
        </ItemPanel>
    );
}
