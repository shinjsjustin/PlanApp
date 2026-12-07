import React, { useState } from 'react';

import { cleanTagName, findTag } from '../../lib/reminderTags';

const MAX_TAG_NAME_LENGTH = 32;

export default function TagPicker({ tags, onPick, onCancel }) {
    const [text, setText] = useState('');
    const typed = text.trim().toLowerCase();
    const matches = typed === '' ? [] : tags.filter((tag) => tag.name.toLowerCase().includes(typed));
    const newName = cleanTagName(text);
    const canCreate = newName !== null && findTag(tags, text) === null;

    return (
        <div className="reminder-tag-picker">
            <label className="reminder-tag-label">
                Tag name
                <input
                    type="text"
                    className="reminder-tag-input"
                    maxLength={MAX_TAG_NAME_LENGTH}
                    value={text}
                    onChange={(event) => setText(event.target.value)}
                />
            </label>
            {matches.map((tag) => (
                <button key={tag.id} type="button" className="reminder-tag-choice" onClick={() => onPick(tag.name)}>{tag.name}</button>
            ))}
            {canCreate && (
                <button type="button" className="reminder-tag-choice" onClick={() => onPick(newName)}>Create tag</button>
            )}
            <button type="button" className="reminder-tag-choice" onClick={onCancel}>Cancel</button>
        </div>
    );
}
