import React, { useEffect, useRef, useState } from 'react';

import useBodyEntries from '../../hooks/useBodyEntries';
import { draftFor, entryDraft } from '../../lib/bodyLog';
import { entryLabel } from '../../lib/bodyView';
import { confirmDiscard } from '../AddressBook/FormDialog';
import LogForm from './LogForm';

const NEW_ENTRY = 'new';

// One card's past entries, newest first. `form` says which form is open: null,
// {id: NEW_ENTRY} or {id, entry}.
const EntryHistory = ({ card, today, onChanged, onDirtyChange }) => {
    const { status, entries, error, add, edit, remove } = useBodyEntries(card.id);
    const [form, setForm] = useState(null);
    // A save settles after renders have moved on, so it reads the open form here.
    const formRef = useRef(null);
    const isDirtyRef = useRef(false);
    const historyRef = useRef(null);

    useEffect(() => () => {
        formRef.current = null;
    }, []);

    const holdFocus = () => historyRef.current.focus({ preventScroll: true });

    // The pop-up only hears Escape and Tab while focus is inside it. The button
    // that opens or closes a form unmounts, so focus moves to what replaced it.
    // Deferred, so the pop-up first notes its opener to hand focus back to.
    useEffect(() => {
        const timer = setTimeout(() => {
            const firstField = historyRef.current.querySelector('input');
            if (firstField) firstField.focus();
            else holdFocus();
        });
        return () => clearTimeout(timer);
    }, [form]);

    const trackDirty = (isDirty) => {
        isDirtyRef.current = isDirty;
        onDirtyChange(isDirty);
    };

    const show = (next) => {
        formRef.current = next;
        setForm(next);
        trackDirty(false);
    };

    const requestShow = (next) => {
        if (confirmDiscard(isDirtyRef.current)) show(next);
    };

    const save = async (opened, payload) => {
        holdFocus(); // Save is disabled while it runs, which would drop focus.
        const didSave = await (opened.entry ? edit(opened.entry.id, payload) : add(payload));
        if (!didSave) return;
        onChanged();
        // Another form may have been opened while the save was running.
        if (formRef.current === opened) show(null);
    };

    const confirmDelete = async (entry) => {
        if (!window.confirm('Delete this entry?')) return;
        holdFocus(); // The focused Delete button goes away with its row.
        if (await remove(entry.id)) onChanged();
    };

    const alert = error && <p role="alert" className="places-error">{error}</p>;

    const logForm = (startDraft, measure) => (
        <>
            {alert}
            <LogForm
                key={form.id}
                startDraft={startDraft}
                measure={measure}
                today={today}
                onSubmit={(payload) => save(form, payload)}
                onCancel={() => requestShow(null)}
                onDirtyChange={trackDirty}
            />
        </>
    );

    return (
        <div ref={historyRef} className="body-history" role="group" aria-label="Past entries" tabIndex={0}>
            {!form && alert}
            {!card.archivedAt && (form?.id === NEW_ENTRY
                ? logForm({ ...draftFor(card), on: today }, card.measure)
                : (
                    <button type="button" className="neon-button" onClick={() => requestShow({ id: NEW_ENTRY })}>
                        Add entry
                    </button>
                ))}
            {status === 'loading' && <p>Loading entries...</p>}
            {status === 'ready' && entries.length === 0 && <p>No entries yet.</p>}
            <ul className="body-entries">
                {entries.map((entry) => (
                    <li key={entry.id}>
                        {form?.id === entry.id ? logForm(entryDraft(entry), entry.measure) : (
                            <div className="body-entry">
                                <span className="body-entry-text">
                                    <span>{entry.doneOn}</span>
                                    <span>{entryLabel(entry)}</span>
                                </span>
                                <button
                                    type="button"
                                    className="neon-button"
                                    onClick={() => requestShow({ id: entry.id, entry })}
                                >
                                    Edit
                                </button>
                                <button type="button" className="neon-button" onClick={() => confirmDelete(entry)}>
                                    Delete
                                </button>
                            </div>
                        )}
                    </li>
                ))}
            </ul>
        </div>
    );
};

export default EntryHistory;
