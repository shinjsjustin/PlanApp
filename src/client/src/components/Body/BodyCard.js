import React from 'react';

import { daysLabel, lastLabel } from '../../lib/bodyView';

const BodyCard = ({ card, isPicked, onPick, onLog, onHistory, onEdit }) => (
    <li className="body-card">
        <button type="button" className="body-card-pick" aria-pressed={isPicked} onClick={onPick}>
            <span className="body-card-name">{card.name}</span>
            <span className="body-card-facts">
                {card.last && <span>{lastLabel(card)}</span>}
                <span>{daysLabel(card.daysSince)}</span>
            </span>
        </button>
        <div className="body-card-actions">
            <button type="button" className="neon-button body-card-log" onClick={onLog}>Log</button>
            <button type="button" className="neon-button body-card-history" onClick={onHistory}>History</button>
            <button type="button" className="neon-button body-card-edit" onClick={onEdit}>Edit</button>
        </div>
    </li>
);

export default BodyCard;
