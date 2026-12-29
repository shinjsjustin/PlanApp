import React from 'react';

const ArchivedCards = ({ cards, onRestore, onHistory }) => {
    if (cards.length === 0) return null;

    return (
        <section className="body-archived">
            <h2>Archived</h2>
            <ul>
                {cards.map((card) => (
                    <li key={card.id}>
                        <span>{card.name}</span>
                        <button type="button" className="neon-button" onClick={() => onRestore(card)}>Restore</button>
                        <button type="button" className="neon-button" onClick={() => onHistory(card)}>History</button>
                    </li>
                ))}
            </ul>
        </section>
    );
};

export default ArchivedCards;
