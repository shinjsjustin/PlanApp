import React, { useState } from 'react';

import { waitedLabel } from '../../lib/projectTabs';

const TITLE_MAX = 80;
const DETAIL_MAX = 2000;

// Title and detail inputs shared by "Add blocker" and a row's Edit.
const BlockerForm = ({ initial, submitLabel, onSubmit, onCancel }) => {
    const [title, setTitle] = useState(initial.title);
    const [detail, setDetail] = useState(initial.detail ?? '');
    const trimmed = title.trim();

    const submit = async () => {
        await onSubmit({ title: trimmed, detail: detail.trim() || null });
        onCancel();
    };

    return (
        <div className="overview-blocker-form">
            <input
                className="overview-input"
                value={title}
                maxLength={TITLE_MAX}
                placeholder="What are you waiting on?"
                aria-label="Blocker title"
                onChange={(event) => setTitle(event.target.value)}
                autoFocus
            />
            <textarea
                className="overview-input overview-textarea"
                value={detail}
                maxLength={DETAIL_MAX}
                rows={2}
                placeholder="Detail (optional)"
                aria-label="Blocker detail"
                onChange={(event) => setDetail(event.target.value)}
            />
            <div className="overview-actions">
                <button type="button" className="neon-button" disabled={!trimmed} onClick={submit}>{submitLabel}</button>
                <button type="button" className="overview-link-button" onClick={onCancel}>Cancel</button>
            </div>
        </div>
    );
};

const BlockerRow = ({ blocker, now, onEdit, onClear }) => {
    const [isMenuOpen, setIsMenuOpen] = useState(false);
    const [isEditing, setIsEditing] = useState(false);

    if (isEditing) {
        return (
            <li className="overview-blocker">
                <BlockerForm
                    initial={blocker}
                    submitLabel="Save"
                    onSubmit={(fields) => onEdit(blocker.id, fields)}
                    onCancel={() => setIsEditing(false)}
                />
            </li>
        );
    }

    const waited = `waited ${waitedLabel(blocker.createdAt, now)}`;
    const meta = blocker.detail ? `${blocker.detail} · ${waited}` : waited;

    return (
        <li className="overview-blocker">
            <span className="overview-blocker-icon" aria-hidden="true">🕒</span>
            <div className="overview-blocker-text">
                <span className="overview-blocker-title">{blocker.title}</span>
                <span className="overview-blocker-meta">{meta}</span>
            </div>
            <div className="overview-menu">
                <button
                    type="button"
                    className="overview-menu-button"
                    aria-label={`Options for ${blocker.title}`}
                    aria-expanded={isMenuOpen}
                    onClick={() => setIsMenuOpen(!isMenuOpen)}
                >
                    ...
                </button>
                {isMenuOpen && (
                    <div className="overview-menu-list" role="menu">
                        <button type="button" role="menuitem" onClick={() => { setIsMenuOpen(false); setIsEditing(true); }}>Edit</button>
                        <button type="button" role="menuitem" onClick={() => { setIsMenuOpen(false); onClear(blocker.id); }}>Clear</button>
                    </div>
                )}
            </div>
        </li>
    );
};

const BlockersCard = ({ blockers, now, onAdd, onEdit, onClear }) => {
    const [isAdding, setIsAdding] = useState(false);

    return (
        <section className="overview-card overview-card--blockers" aria-label="Blockers">
            <h2 className="overview-card-heading overview-card-heading--slate">
                <span>BLOCKERS</span>
                <span>{blockers.length} WAITING</span>
            </h2>
            <ul className="overview-blocker-list">
                {blockers.map((blocker) => (
                    <BlockerRow key={blocker.id} blocker={blocker} now={now} onEdit={onEdit} onClear={onClear} />
                ))}
            </ul>
            {isAdding ? (
                <BlockerForm
                    initial={{ title: '', detail: null }}
                    submitLabel="Add"
                    onSubmit={onAdd}
                    onCancel={() => setIsAdding(false)}
                />
            ) : (
                <button type="button" className="overview-link-button" onClick={() => setIsAdding(true)}>+ Add blocker</button>
            )}
        </section>
    );
};

export default BlockersCard;
