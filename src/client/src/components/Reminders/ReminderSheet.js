import React, { useState } from 'react';

import ItemPanel from './ItemPanel';
import LaterChoices from './LaterChoices';
import TagPicker from './TagPicker';
import '../Styling/Reminders.css';

// Phone sheet for one reminder. Actions close it only when they return true.
export default function ReminderSheet({ reminder, now, actions, allTags, onEdit, onClose }) {
    const { id, title, tags = [] } = reminder;
    const [panel, setPanel] = useState(null);
    const toggle = (name) => setPanel(panel === name ? null : name);
    const offeredTags = allTags.filter((tag) => !tags.some((own) => own.id === tag.id));

    const closeAfter = async (call) => {
        if (await call()) onClose();
    };

    const pickTag = async (name) => {
        if (await actions.addTag(id, name)) setPanel(null);
    };

    return (
        <ItemPanel title={title} onClose={onClose}>
            <div className="reminder-sheet-actions">
                <button type="button" className="reminder-card-button reminder-sheet-done" onClick={() => closeAfter(() => actions.done(id))}>Done</button>
                <button type="button" className="reminder-card-button reminder-card-button--dismiss" onClick={() => toggle('dismiss')}>Dismiss</button>
                <button type="button" className="reminder-card-button" onClick={() => toggle('later')}>Later</button>
                <button type="button" className="reminder-card-button" onClick={() => toggle('tag')}>+ Tag</button>
                <button type="button" className="reminder-card-button" onClick={() => onEdit(reminder)}>Edit</button>
            </div>
            {panel === 'later' && <LaterChoices now={now} onPick={(iso) => closeAfter(() => actions.snooze(id, iso))} />}
            {panel === 'tag' && <TagPicker tags={offeredTags} onPick={pickTag} onCancel={() => setPanel(null)} />}
            {panel === 'dismiss' && (
                <div className="reminder-card-confirm">
                    <span>Are you sure?</span>
                    <button type="button" className="reminder-card-button" onClick={() => closeAfter(() => actions.dismiss(id))}>Yes</button>
                    <button type="button" className="reminder-card-button" onClick={() => setPanel(null)}>No</button>
                </div>
            )}
        </ItemPanel>
    );
}
