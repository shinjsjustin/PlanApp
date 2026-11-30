import React from 'react';

import { changeTimeLabel, noteTitle } from '../../lib/projectTabs';

const FrontierNoteCard = ({ note, now }) => {
    const title = note ? noteTitle(note.text) : '';
    // The body is everything after the title line, shown in full.
    const body = note ? note.text.trim().slice(title.length).trim() : '';

    return (
        <section className="overview-card overview-card--note" aria-label="Frontier note">
            <h3 className="overview-card-heading">
                <span>Frontier note</span>
                {note && <span>Saved {changeTimeLabel(note.updatedAt, now)}</span>}
            </h3>
            {note ? (
                <>
                    <p className="overview-note-title">{title}</p>
                    {body && <p className="overview-note-body">{body}</p>}
                </>
            ) : (
                <p className="overview-empty">No notes yet</p>
            )}
        </section>
    );
};

export default FrontierNoteCard;
