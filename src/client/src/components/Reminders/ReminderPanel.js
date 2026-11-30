import React, { useState } from 'react';

import ItemPanel from './ItemPanel';
import LaterChoices from './LaterChoices';
import '../Styling/Waiting.css';

const CONFIRM_TEXT = 'Are you sure?';

// A reminder opened from its row. Each call answers true when it worked; if not,
// `error` (the hook's message) shows here and the panel stays open.
export default function ReminderPanel({ reminder, now, error, actions, onEdit, onClose }) {
    const [mode, setMode] = useState('actions');
    const [pendingAsk, setPendingAsk] = useState(null);
    const [didFail, setDidFail] = useState(false);
    const isOpen = reminder.status === 'open';

    const run = async (call) => {
        const didSucceed = await call();
        if (didSucceed) onClose();
        else setDidFail(true);
    };

    const confirmed = () => {
        const call = pendingAsk === 'delete' ? actions.remove : actions.dismiss;
        setPendingAsk(null);
        run(() => call(reminder.id));
    };

    return (
        <ItemPanel title={reminder.title} onClose={onClose}>
            {didFail && error && <p role="alert" className="places-error">{error}</p>}

            {pendingAsk && (
                <div className="item-panel-actions">
                    <p>{CONFIRM_TEXT}</p>
                    <button type="button" className="neon-button waiting-danger" onClick={confirmed}>Yes</button>
                    <button type="button" className="neon-button" onClick={() => setPendingAsk(null)}>No</button>
                </div>
            )}
            {!pendingAsk && mode === 'later' && (
                <LaterChoices now={now} onPick={(until) => run(() => actions.snooze(reminder.id, until))} />
            )}
            {!pendingAsk && mode === 'actions' && isOpen && (
                <div className="item-panel-actions">
                    <button type="button" className="neon-button waiting-done" onClick={() => run(() => actions.done(reminder.id))}>Done</button>
                    <button type="button" className="neon-button" onClick={() => setMode('later')}>Later</button>
                    <button type="button" className="neon-button" onClick={() => onEdit(reminder)}>Edit</button>
                    <button type="button" className="neon-button waiting-danger" onClick={() => setPendingAsk('dismiss')}>Dismiss</button>
                </div>
            )}
            {!pendingAsk && mode === 'actions' && !isOpen && (
                <div className="item-panel-actions">
                    <button type="button" className="neon-button" onClick={() => run(() => actions.reopen(reminder.id))}>Reopen</button>
                    <button type="button" className="neon-button waiting-danger" onClick={() => setPendingAsk('delete')}>Delete</button>
                </div>
            )}
        </ItemPanel>
    );
}
