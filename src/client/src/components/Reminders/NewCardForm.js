import React, { useEffect, useState } from 'react';

import { newCardBody } from '../../lib/waitingCards';
import TagPicker from './TagPicker';
import '../Styling/Places.css';

const MAX_TITLE_LENGTH = 500;
const TIME_NEEDS_DATE = 'Pick a date to go with the time.';

const EMPTY = { title: '', dueDate: '', dueTime: '', tags: [] };

export default function NewCardForm({ allTags, saveFailed, onSubmit, onCancel, onDirtyChange }) {
    const [draft, setDraft] = useState(EMPTY);
    const [isPicking, setIsPicking] = useState(false);
    const [error, setError] = useState(null);
    const isDirty = JSON.stringify(draft) !== JSON.stringify(EMPTY);

    useEffect(() => {
        if (onDirtyChange) onDirtyChange(isDirty);
    }, [isDirty]); // eslint-disable-line react-hooks/exhaustive-deps

    const update = (changes) => setDraft((current) => ({ ...current, ...changes }));
    const setField = (field) => (event) => update({ [field]: event.target.value });

    const pickTag = (name) => {
        setIsPicking(false);
        if (!draft.tags.includes(name)) update({ tags: [...draft.tags, name] });
    };
    const removeTag = (name) => update({ tags: draft.tags.filter((tag) => tag !== name) });

    const submit = (event) => {
        event.preventDefault();
        if (draft.dueTime && !draft.dueDate) {
            setError(TIME_NEEDS_DATE);
            return;
        }
        setError(null);
        onSubmit(newCardBody(draft));
    };

    return (
        <form className="place-form" onSubmit={submit} noValidate>
            <label className="place-field">
                Title
                <input
                    className="place-input"
                    type="text"
                    maxLength={MAX_TITLE_LENGTH}
                    value={draft.title}
                    onChange={setField('title')}
                />
            </label>
            <label className="place-field">
                Date
                <input className="place-input" type="date" value={draft.dueDate} onChange={setField('dueDate')} />
            </label>
            <label className="place-field">
                Time
                <input className="place-input" type="time" value={draft.dueTime} onChange={setField('dueTime')} />
            </label>

            <div className="place-field">
                {draft.tags.map((name) => (
                    <button
                        key={name}
                        type="button"
                        className="reminder-tag-choice"
                        aria-label={`Remove ${name}`}
                        onClick={() => removeTag(name)}
                    >
                        {name} ×
                    </button>
                ))}
                {isPicking ? (
                    <TagPicker tags={allTags} onPick={pickTag} onCancel={() => setIsPicking(false)} />
                ) : (
                    <button type="button" className="neon-button" onClick={() => setIsPicking(true)}>Add tag</button>
                )}
            </div>

            {error && <p className="places-error" role="alert">{error}</p>}
            {saveFailed && <p className="places-error" role="alert">Could not save the card. Please try again.</p>}

            <div className="place-actions">
                <button type="submit" className="neon-button" disabled={draft.title.trim() === ''}>Save</button>
                {onCancel && <button type="button" className="neon-button" onClick={onCancel}>Cancel</button>}
            </div>
        </form>
    );
}
