import React from 'react';

import { cardsFor, daysLabel } from '../../lib/bodyView';

const ROLE_NAMES = { main: 'Main', secondary: 'Secondary' };

const MuscleDetails = ({ muscle, cards }) => (
    <>
        <h2>{muscle.name}</h2>
        <p>{daysLabel(muscle.daysSince)}</p>
        <ul className="body-worked-by">
            {cardsFor(muscle.area, cards).map(({ card, role }) => (
                <li key={card.id}>{`${card.name} (${ROLE_NAMES[role]})`}</li>
            ))}
        </ul>
    </>
);

const CardDetails = ({ card, areas }) => {
    const namesOf = (keys) => keys.map((key) => areas.find(({ area }) => area === key)?.name).join(', ');

    return (
        <>
            <h2>{card.name}</h2>
            <p>{`Main: ${namesOf(card.main)}`}</p>
            {card.secondary.length > 0 && <p>{`Secondary: ${namesOf(card.secondary)}`}</p>}
        </>
    );
};

const MusclePanel = ({ areas, cards, selection, onPickArea }) => {
    const muscle = selection?.kind === 'area' ? areas.find(({ area }) => area === selection.area) : null;
    const card = selection?.kind === 'card' ? cards.find(({ id }) => id === selection.id) : null;

    return (
        <div className="body-panel">
            <label className="body-muscle">
                Muscle
                <select value={muscle?.area ?? ''} onChange={(event) => onPickArea(event.target.value)}>
                    <option value="">Pick a muscle</option>
                    {areas.map(({ area, name }) => <option key={area} value={area}>{name}</option>)}
                </select>
            </label>
            {(muscle || card) && (
                <div className="body-details">
                    {muscle && <MuscleDetails muscle={muscle} cards={cards} />}
                    {card && <CardDetails card={card} areas={areas} />}
                </div>
            )}
        </div>
    );
};

export default MusclePanel;
