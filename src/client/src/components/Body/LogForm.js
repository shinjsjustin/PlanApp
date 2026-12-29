import React, { useEffect, useRef, useState } from 'react';

import { draftFor, toPayload, validate } from '../../lib/bodyLog';

const AMOUNT_LABELS = { reps: 'Reps', feet: 'Feet', steps: 'Steps', seconds: 'Seconds' };

// Controlled form for one entry. `onSubmit(payload)` is called only with a valid
// draft, and not again until it settles.
export default function LogForm({ card, onSubmit, onCancel, onDirtyChange }) {
    const [startDraft] = useState(() => draftFor(card));
    const [draft, setDraft] = useState(startDraft);
    const [errors, setErrors] = useState({});
    const [isSaving, setIsSaving] = useState(false);
    // State alone is too late to stop a second submit in the same tick.
    const savingRef = useRef(false);
    const isDirty = JSON.stringify(draft) !== JSON.stringify(startDraft);

    useEffect(() => {
        onDirtyChange(isDirty);
    }, [isDirty]); // eslint-disable-line react-hooks/exhaustive-deps

    const submit = async (event) => {
        event.preventDefault();
        if (savingRef.current) return;
        const found = validate(draft);
        setErrors(found);
        if (Object.keys(found).length > 0) return;
        savingRef.current = true;
        setIsSaving(true);
        await onSubmit(toPayload(draft));
        savingRef.current = false;
        setIsSaving(false);
    };

    const field = (name, label, inputMode) => (
        <label className="place-field">
            {label}
            <input
                className="place-input"
                type="text"
                inputMode={inputMode}
                value={draft[name]}
                onChange={(event) => setDraft((current) => ({ ...current, [name]: event.target.value }))}
            />
        </label>
    );

    return (
        <form className="place-form body-log-form" onSubmit={submit} noValidate>
            {field('sets', 'Sets', 'numeric')}
            {field('amount', AMOUNT_LABELS[card.measure], 'numeric')}
            {field('pounds', 'Pounds', 'decimal')}

            {Object.entries(errors).map(([name, message]) => (
                <p key={name} className="places-error" role="alert">{message}</p>
            ))}

            <div className="place-actions">
                <button type="submit" className="neon-button" disabled={isSaving}>Save</button>
                <button type="button" className="neon-button" onClick={onCancel}>Cancel</button>
            </div>
        </form>
    );
}
