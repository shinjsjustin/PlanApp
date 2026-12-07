import React, { useEffect, useState } from 'react';

import PushButton from './PushButton';

const VIEW_ITEMS = [
    { value: 'snoozed', label: 'Snoozed' },
    { value: 'history', label: 'History' },
];

const RemindersMenu = ({ places, placeValue, sort, sorts, allPlaces, noPlace, onView, onPlace, onSort }) => {
    const [isOpen, setIsOpen] = useState(false);

    useEffect(() => {
        if (!isOpen) return undefined;
        const closeOnEscape = (event) => {
            if (event.key === 'Escape') setIsOpen(false);
        };
        document.addEventListener('keydown', closeOnEscape);
        return () => document.removeEventListener('keydown', closeOnEscape);
    }, [isOpen]);

    const choose = (handler) => (value) => {
        handler(value);
        setIsOpen(false);
    };

    return (
        <div className="reminders-menu">
            <button
                type="button"
                className="neon-button"
                aria-label="More"
                aria-expanded={isOpen}
                onClick={() => setIsOpen(!isOpen)}
            >
                ...
            </button>
            {isOpen && (
                <div className="reminders-menu-panel reminders-controls">
                    <PushButton />
                    <a href="/shortcuts" className="neon-button">Shortcuts</a>
                    {VIEW_ITEMS.map(({ value, label }) => (
                        <button key={value} type="button" className="neon-button" onClick={() => choose(onView)(value)}>
                            {label}
                        </button>
                    ))}
                    <label>
                        Place
                        <select className="place-input" value={placeValue} onChange={(event) => choose(onPlace)(event.target.value)}>
                            <option value={allPlaces}>All</option>
                            {places.map((place) => (
                                <option key={place.id} value={place.id}>{place.name}</option>
                            ))}
                            <option value={noPlace}>No place</option>
                        </select>
                    </label>
                    <label>
                        Sort
                        <select className="place-input" value={sort} onChange={(event) => choose(onSort)(event.target.value)}>
                            {sorts.map(({ value, label }) => (
                                <option key={value} value={value}>{label}</option>
                            ))}
                        </select>
                    </label>
                </div>
            )}
        </div>
    );
};

export default RemindersMenu;
