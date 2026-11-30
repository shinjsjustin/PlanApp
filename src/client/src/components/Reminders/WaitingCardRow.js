import React from 'react';

import { WEIGHT_TAGS, cardWaited } from '../../lib/waitingLabels';
import '../Styling/Reminders.css';
import '../Styling/Waiting.css';

export default function WaitingCardRow({ card, now, onOpen }) {
    return (
        <li className="waiting-row waiting-row--card">
            <button type="button" className="reminder-row-button" onClick={() => onOpen(card)}>
                <span className="reminder-row-text">
                    <span className="waiting-title">{card.title}</span>
                    {card.body && <span className="waiting-line">{card.body}</span>}
                    <span className="waiting-meta">
                        <span className={`waiting-weight--${card.weight}`}>{WEIGHT_TAGS[card.weight]}</span>
                        <span className="waiting-line">{`Waited ${cardWaited(card.createdAt, now)}`}</span>
                    </span>
                </span>
                <span className="row-arrow" aria-hidden="true">&gt;</span>
            </button>
        </li>
    );
}
