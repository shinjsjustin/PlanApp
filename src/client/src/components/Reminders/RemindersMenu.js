import React, { useEffect, useState } from 'react';

import PushButton from './PushButton';

const RemindersMenu = () => {
    const [isOpen, setIsOpen] = useState(false);

    useEffect(() => {
        if (!isOpen) return undefined;
        const closeOnEscape = (event) => {
            if (event.key === 'Escape') setIsOpen(false);
        };
        document.addEventListener('keydown', closeOnEscape);
        return () => document.removeEventListener('keydown', closeOnEscape);
    }, [isOpen]);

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
                </div>
            )}
        </div>
    );
};

export default RemindersMenu;
