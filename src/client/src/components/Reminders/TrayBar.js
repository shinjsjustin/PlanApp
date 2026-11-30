import React, { useState } from 'react';

import { autoSendLabel, sentLabel, trayLineText } from '../../lib/waitingLabels';
import '../Styling/Waiting.css';

// Done and Reply wait here until Justin sends them to Bourne or the timer does.
// The hook actions reject with an error that is shown in the bar.
export default function TrayBar({ tray, timeZone, now, onUndo, onSend }) {
    const [isOpen, setIsOpen] = useState(false);
    const [error, setError] = useState(null);

    const run = async (call) => {
        try {
            setError(null);
            await call();
        } catch (err) {
            setError(err.message);
        }
    };

    if (tray.lines.length === 0) {
        return tray.lastBatch && (
            <p className="tray-bar tray-bar--sent">{sentLabel(tray.lastBatch, timeZone)}</p>
        );
    }

    return (
        <section className="tray-bar" aria-label="Tray">
            <div className="tray-bar-top">
                <span>{`${tray.lines.length} ready for Bourne · ${autoSendLabel(tray.autoSendAt, now)}`}</span>
                <button
                    type="button"
                    className="neon-button"
                    aria-label={isOpen ? 'Close tray' : 'Open tray'}
                    aria-expanded={isOpen}
                    onClick={() => setIsOpen((prev) => !prev)}
                >
                    {isOpen ? 'v' : '^'}
                </button>
            </div>
            {error && <p role="alert" className="places-error">{error}</p>}
            {isOpen && (
                <>
                    <ul className="tray-lines">
                        {tray.lines.map((line) => (
                            <li key={line.id} className="tray-line">
                                <div>
                                    <p className="waiting-line">{trayLineText(line)}</p>
                                    {line.kind === 'reply' && <p className="tray-reply">{line.replyText}</p>}
                                </div>
                                <button type="button" className="neon-button" onClick={() => run(() => onUndo(line.id))}>Undo</button>
                            </li>
                        ))}
                    </ul>
                    <button type="button" className="neon-button tray-send" onClick={() => run(onSend)}>Send to Bourne</button>
                </>
            )}
        </section>
    );
}
