import React, { useState } from 'react';
import { useParams } from 'react-router-dom';

import NoteEditor from './NoteEditor';
import useIsPhone from '../../hooks/useIsPhone';
import useProjectNotes from '../../hooks/useProjectNotes';
import { noteTitle, notePreview } from '../../lib/projectTabs';
import '../Styling/ProjectNotes.css';

const NEW_NOTE = 'new';

const dateLabel = (iso) => new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });

// The Notes tab: the list of notes and the editor for the open one.
const NotesTab = () => {
    const { id } = useParams();
    const isPhone = useIsPhone();
    const { status, notes, error, createNote, updateNote, deleteNote, reload } = useProjectNotes(id);
    // null: nothing open, NEW_NOTE: blank editor, otherwise a note id.
    const [openId, setOpenId] = useState(null);

    const openNote = notes.find((note) => note.id === openId) ?? null;
    const isEditing = openId === NEW_NOTE || openNote !== null;

    const save = async (noteId, text) => {
        if (noteId === null) {
            const created = await createNote(text);
            if (created?.id !== undefined) setOpenId(created.id);
            return;
        }
        await updateNote(noteId, text);
    };

    const remove = async (noteId) => {
        await deleteNote(noteId);
        setOpenId(null);
    };

    if (status === 'loading') {
        return <section className="project-tab-panel notes-tab" aria-label="Notes"><p className="notes-status">Loading notes…</p></section>;
    }

    if (status === 'error') {
        return (
            <section className="project-tab-panel notes-tab" aria-label="Notes">
                <p className="notes-error" role="alert">{error}</p>
                <button type="button" className="neon-button" onClick={reload}>Try again</button>
            </section>
        );
    }

    const showList = !isPhone || !isEditing;
    const showEditor = isEditing;

    return (
        <section className="project-tab-panel notes-tab" aria-label="Notes">
            {error && <p className="notes-error" role="alert">{error}</p>}
            <div className="notes-layout">
                {showList && (
                    <div className="notes-list-pane">
                        <div className="notes-header">
                            <p className="notes-summary">Notes · {notes.length} saved · the newest shows on Overview</p>
                            <button type="button" className="notes-new" onClick={() => setOpenId(NEW_NOTE)}>
                                + New note
                            </button>
                        </div>
                        <ul className="notes-list">
                            {notes.map((note) => (
                                <li key={note.id}>
                                    <button
                                        type="button"
                                        className={note.id === openId ? 'notes-card notes-card--open' : 'notes-card'}
                                        onClick={() => setOpenId(note.id)}
                                    >
                                        <span className="notes-card-title">{noteTitle(note.text)}</span>
                                        <span className="notes-card-date">{dateLabel(note.updatedAt)}</span>
                                        <span className="notes-card-preview">{notePreview(note.text)}</span>
                                    </button>
                                </li>
                            ))}
                        </ul>
                    </div>
                )}
                {showEditor && (
                    <NoteEditor
                        key={openId}
                        note={openNote}
                        isPhone={isPhone}
                        onSave={save}
                        onDelete={remove}
                        onBack={() => setOpenId(null)}
                    />
                )}
            </div>
        </section>
    );
};

export default NotesTab;
