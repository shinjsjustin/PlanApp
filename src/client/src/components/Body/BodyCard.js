import React from 'react';

import { daysLabel, lastLabel } from '../../lib/bodyView';

const BodyCard = ({ card, isPicked, onPick, onLog }) => (
    <li className="body-card">
        <button type="button" className="body-card-pick" aria-pressed={isPicked} onClick={onPick}>
            <span className="body-card-name">{card.name}</span>
            {card.last && <span>{lastLabel(card)}</span>}
            <span>{daysLabel(card.daysSince)}</span>
        </button>
        <button type="button" className="neon-button body-card-log" onClick={onLog}>Log</button>
    </li>
);

export default BodyCard;
