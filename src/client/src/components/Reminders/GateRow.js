import React from 'react';

import { closeLabel, countdown } from '../../lib/waitingLabels';
import '../Styling/Reminders.css';
import '../Styling/Waiting.css';

export default function GateRow({ gate, now, timeZone, onOpen }) {
    const isHeld = gate.outcome === 'held';

    return (
        <li className="waiting-row waiting-row--gate waiting-row--gate-small">
            <button type="button" className="reminder-row-button" onClick={() => onOpen(gate)}>
                <span className="reminder-row-text">
                    <span className="waiting-title">{gate.title}</span>
                    {gate.area && <span className="waiting-line">{gate.area}</span>}
                    <span className="waiting-meta">
                        {isHeld ? (
                            <span className="waiting-held">Held</span>
                        ) : (
                            <>
                                <span>{closeLabel(gate.closesAt, now, timeZone)}</span>
                                <span className="waiting-countdown">{countdown(gate.closesAt, now)}</span>
                            </>
                        )}
                    </span>
                </span>
                <span className="row-arrow" aria-hidden="true">&gt;</span>
            </button>
        </li>
    );
}
