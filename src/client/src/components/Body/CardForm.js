import React, { useEffect, useId, useRef, useState } from 'react';

import {
    MEASURE_OPTIONS, cycleRole, emptyDraft, fromCard, pickedAreas, setRole, toPayload, validate,
} from '../../lib/bodyCardForm';
import { labelText } from '../../lib/muscleLabel';
import BodyDiagram from './BodyDiagram';

const ROLE_OPTIONS = [
    { value: '', label: 'None' },
    { value: 'main', label: 'Main' },
    { value: 'secondary', label: 'Secondary' },
];

// Controlled form for a new card (`card` is null) or an edit. `onSubmit(payload)` is
// called only with a valid draft. Neither it nor `onArchive` runs while one is pending.
export default function CardForm({ card, areas, error, onSubmit, onArchive, onCancel, onDirtyChange }) {
    const [initialDraft] = useState(() => (card ? fromCard(card) : emptyDraft()));
    const [draft, setDraft] = useState(initialDraft);
    const [errors, setErrors] = useState({});
    const [isSaving, setIsSaving] = useState(false);
    const [lastPickedArea, setLastPickedArea] = useState(null);
    // State alone is too late to stop a second submit in the same tick.
    const savingRef = useRef(false);
    const nameRef = useRef(null);
    const idPrefix = useId();
    // Compared field by field, since picking a muscle again reorders `roles`.
    const snapshot = ({ name, measure, roles }) => JSON.stringify([name, measure, areas.map(({ area }) => roles[area])]);
    const isDirty = snapshot(draft) !== snapshot(initialDraft);

    useEffect(() => {
        onDirtyChange(isDirty);
    }, [isDirty]); // eslint-disable-line react-hooks/exhaustive-deps

    const run = async (action) => {
        if (savingRef.current) return;
        savingRef.current = true;
        setIsSaving(true);
        await action();
        savingRef.current = false;
        setIsSaving(false);
    };

    const submit = (event) => {
        event.preventDefault();
        if (savingRef.current) return;
        const found = validate(draft);
        setErrors(found);
        // The muscle list is long, so a bad name may be scrolled out of sight.
        if (found.name) nameRef.current.focus();
        if (Object.keys(found).length > 0) return;
        run(() => onSubmit(toPayload(draft)));
    };

    const archive = () => {
        if (savingRef.current || !window.confirm('Archive this card? Its history is kept.')) return;
        run(onArchive);
    };

    const pick = (area) => {
        setLastPickedArea(area);
        setDraft((current) => cycleRole(current, area));
    };
    const lastPicked = areas.find(({ area }) => area === lastPickedArea);

    const errorProps = (key) => ({
        'aria-invalid': Boolean(errors[key]),
        'aria-describedby': errors[key] ? `${idPrefix}-${key}-error` : undefined,
    });

    const errorText = (key) => errors[key]
        && <p id={`${idPrefix}-${key}-error`} className="places-error" role="alert">{errors[key]}</p>;

    return (
        <form className="place-form body-card-form" onSubmit={submit} noValidate>
            <div className="place-field">
                <label htmlFor={`${idPrefix}-name`}>Name</label>
                <input
                    ref={nameRef}
                    id={`${idPrefix}-name`}
                    className="place-input"
                    type="text"
                    value={draft.name}
                    {...errorProps('name')}
                    onChange={(event) => setDraft((current) => ({ ...current, name: event.target.value }))}
                />
                {errorText('name')}
            </div>

            <div className="place-field">
                <label htmlFor={`${idPrefix}-measure`}>Measure</label>
                <select
                    id={`${idPrefix}-measure`}
                    className="place-input"
                    value={draft.measure}
                    onChange={(event) => setDraft((current) => ({ ...current, measure: event.target.value }))}
                >
                    {MEASURE_OPTIONS.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
                </select>
            </div>

            <p className="body-pick-hint">Pick once for main, twice for secondary.</p>
            <BodyDiagram areas={pickedAreas(areas, draft.roles)} roles={draft.roles} onPick={pick} showRoles />
            {/* Phones have no hover, so this is their muscle label. */}
            <p className="body-picked" role="status">
                {lastPicked && labelText(lastPicked.name, draft.roles[lastPicked.area])}
            </p>

            <div className="body-roles">
                {areas.map(({ area, name }) => (
                    <div key={area} className="body-role">
                        <label htmlFor={`${idPrefix}-${area}`}>{name}</label>
                        <select
                            id={`${idPrefix}-${area}`}
                            className="place-input"
                            value={draft.roles[area] ?? ''}
                            {...errorProps('main')}
                            onChange={(event) => setDraft((current) => setRole(current, area, event.target.value))}
                        >
                            {ROLE_OPTIONS.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
                        </select>
                    </div>
                ))}
            </div>
            {card && (
                <p>
                    Past entries keep the measure they were logged with. Changing muscles relights the body from
                    past workouts.
                </p>
            )}
            {/* Pinned, so Save and its errors are seen wherever this long form is scrolled. */}
            <div className="body-form-footer">
                {errorText('main')}
                {error && <p role="alert" className="places-error">{error}</p>}

                <div className="place-actions">
                    <button type="submit" className="neon-button" disabled={isSaving}>Save</button>
                    <button type="button" className="neon-button" onClick={onCancel}>Cancel</button>
                    {card && (
                        <button type="button" className="neon-button" disabled={isSaving} onClick={archive}>
                            Archive
                        </button>
                    )}
                </div>
            </div>
        </form>
    );
}
