import React, { useEffect } from 'react';

import useIsPhone from '../../hooks/useIsPhone';
import '../Styling/Waiting.css';

// Side panel on desktop, bottom sheet on phone. Escape or Close shuts it.
export default function ItemPanel({ title, onClose, children }) {
    const isPhone = useIsPhone();

    useEffect(() => {
        const onKeyDown = (event) => {
            if (event.key === 'Escape') onClose();
        };
        document.addEventListener('keydown', onKeyDown);
        return () => document.removeEventListener('keydown', onKeyDown);
    }, [onClose]);

    return (
        <aside className={`item-panel ${isPhone ? 'item-panel--sheet' : 'item-panel--side'}`} aria-label={title}>
            {isPhone && <div className="item-panel-handle" aria-hidden="true" />}
            <div className="item-panel-top">
                <h2 className="item-panel-title">{title}</h2>
                <button type="button" className="neon-button" onClick={onClose}>Close</button>
            </div>
            {children}
        </aside>
    );
}
