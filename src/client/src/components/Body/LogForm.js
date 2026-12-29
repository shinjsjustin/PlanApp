import React, { useEffect, useId, useRef, useState } from 'react';

import { AMOUNT_LABELS, draftFor, toPayload, validate } from '../../lib/bodyLog';

// Controlled form for one entry. `onSubmit(payload)` is called only with a valid
// draft, and not again until it settles.
// A quick log passes only `card`; history passes `startDraft` and `measure` instead.
export default function LogForm({
    card, startDraft, measure = card?.measure, today, onSubmit, onCancel, onDirtyChange,
}) {
    const [initialDraft] = useState(() => startDraft ?? draftFor(card));
    const [draft, setDraft] = useState(initialDraft);
    const idPrefix = useId();
    const [errors, setErrors] = useState({});
    const [isSaving, setIsSaving] = useState(false);
    // State alone is too late to stop a second submit in the same tick.
    const savingRef = useRef(false);
    const isDirty = JSON.stringify(draft) !== JSON.stringify(initialDraft);

    useEffect(() => {
        onDirtyChange(isDirty);
    }, [isDirty]); // eslint-disable-line react-hooks/exhaustive-deps

    const submit = async (event) => {
        event.preventDefault();
        if (savingRef.current) return;
        const found = validate(draft, { measure, today });
        setErrors(found);
        if (Object.keys(found).length > 0) return;
        savingRef.current = true;
        setIsSaving(true);
        await onSubmit(toPayload(draft));
        savingRef.current = false;
        setIsSaving(false);
    };

    const field = (name, label, inputProps) => {
        const errorId = `${idPrefix}-${name}-error`;
        return (
            <div>
                <label className="place-field">
                    {label}
                    <input
                        className="place-input"
                        {...inputProps}
                        value={draft[name]}
                        aria-invalid={Boolean(errors[name])}
                        aria-describedby={errors[name] ? errorId : undefined}
                        onChange={(event) => setDraft((current) => ({ ...current, [name]: event.target.value }))}
                    />
                </label>
                {errors[name] && <p id={errorId} className="places-error" role="alert">{errors[name]}</p>}
            </div>
        );
    };

    return (
        <form className="place-form body-log-form" onSubmit={submit} noValidate>
            {field('sets', 'Sets', { type: 'text', inputMode: 'numeric' })}
            {field('amount', AMOUNT_LABELS[measure], { type: 'text', inputMode: 'numeric' })}
            {field('pounds', 'Pounds', { type: 'text', inputMode: 'decimal' })}
            {'on' in draft && field('on', 'Date', { type: 'date', max: today })}

            <div className="place-actions">
                <button type="submit" className="neon-button" disabled={isSaving}>Save</button>
                <button type="button" className="neon-button" onClick={onCancel}>Cancel</button>
            </div>
        </form>
    );
}
