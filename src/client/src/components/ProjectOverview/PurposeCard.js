import React, { useState } from 'react';

// The project's purpose: text until tapped, then an editor with Save and Cancel.
const PurposeCard = ({ purpose, onSave }) => {
    const [draft, setDraft] = useState(null);
    const isEditing = draft !== null;

    const save = async () => {
        await onSave(draft);
        setDraft(null);
    };

    return (
        <section className="overview-card" aria-label="Purpose">
            <h2 className="overview-card-heading">Purpose</h2>
            {isEditing ? (
                <>
                    <textarea
                        className="overview-input overview-textarea"
                        value={draft}
                        maxLength={2000}
                        rows={4}
                        aria-label="Purpose"
                        onChange={(event) => setDraft(event.target.value)}
                        autoFocus
                    />
                    <div className="overview-actions">
                        <button type="button" className="neon-button" onClick={save}>Save</button>
                        <button type="button" className="overview-link-button" onClick={() => setDraft(null)}>Cancel</button>
                    </div>
                </>
            ) : (
                <button type="button" className="overview-purpose" onClick={() => setDraft(purpose)}>
                    {purpose || 'Tap to add a purpose'}
                </button>
            )}
        </section>
    );
};

export default PurposeCard;
