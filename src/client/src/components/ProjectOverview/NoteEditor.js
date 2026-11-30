import React, { useState } from 'react';

import ConfirmDialog from '../Project/ConfirmDialog';

// One note's text box. `note` is null for a blank new note. Save and Delete
// report back through props; the parent owns the list and the open note.
const NoteEditor = ({ note, onSave, onDelete, onBack, isPhone }) => {
    const savedText = note ? note.text : '';
    const [draft, setDraft] = useState(savedText);
    const [isAsking, setIsAsking] = useState(false);
    const isDirty = draft !== savedText;
    const canSave = isDirty && draft.trim() !== '';

    const confirmDelete = () => {
        setIsAsking(false);
        onDelete(note.id);
    };

    return (
        <div className="notes-editor">
            {isPhone && (
                <button type="button" className="notes-back" onClick={onBack}>
                    ‹ Notes
                </button>
            )}
            <textarea
                className="notes-textarea"
                aria-label="Note"
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
            />
            <div className="notes-editor-actions">
                <button type="button" className="notes-save" disabled={!canSave} onClick={() => onSave(note?.id ?? null, draft)}>
                    Save
                </button>
                {isDirty && <span className="notes-unsaved">Not saved yet</span>}
                {note && (
                    <button type="button" className="notes-delete" onClick={() => setIsAsking(true)}>
                        Delete
                    </button>
                )}
            </div>
            {isAsking && (
                <ConfirmDialog
                    title="Delete this note?"
                    message="This cannot be undone."
                    confirmLabel="Delete"
                    onConfirm={confirmDelete}
                    onCancel={() => setIsAsking(false)}
                />
            )}
        </div>
    );
};

export default NoteEditor;
