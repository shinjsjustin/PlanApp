import React, { useState } from 'react';

import { deadlineError, defaultDeadline } from '../../lib/trackDeadline';
import '../Styling/Track.css';

// Asks for a deadline for one to-do. `initial` is set when moving an item that already has one.
export default function DeadlineDialog({ title, today, initial, onSave, onCancel }) {
    const [value, setValue] = useState(initial ?? defaultDeadline(today));
    const message = deadlineError(value, today);

    const submit = (event) => {
        event.preventDefault();
        if (!message) onSave(value);
    };

    return (
        <div className="track-dialog-backdrop">
            <form className="track-dialog" role="dialog" aria-modal="true" aria-label="Deadline" onSubmit={submit}>
                <p className="track-dialog-title">{title}</p>
                <label className="track-dialog-field">
                    Deadline
                    <input type="date" value={value} min={today} onChange={(e) => setValue(e.target.value)} />
                </label>
                {message && <p className="track-dialog-error" role="alert">{message}</p>}
                <div className="track-dialog-actions">
                    <button type="submit" disabled={Boolean(message)}>Save</button>
                    <button type="button" onClick={onCancel}>Cancel</button>
                </div>
            </form>
        </div>
    );
}
