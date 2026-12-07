import React, { useState } from 'react';

import { formatAlert, formatDue, formatRepeat } from '../../lib/reminderLabels';
import LaterChoices from './LaterChoices';
import TagPicker from './TagPicker';
import '../Styling/Reminders.css';

const TRIGGER_LABELS = { arrive: 'Arrive', leave: 'Leave' };

const detailLines = ({ place, subcategory, person, project, todo, dueDate, dueTime, alertAt, trigger, snoozedUntil, repeat }) =>
    Object.entries({
        place: place && place.label,
        subcategory: subcategory && subcategory.label,
        due: formatDue(dueDate, dueTime),
        alert: formatAlert(alertAt),
        trigger: TRIGGER_LABELS[trigger],
        person: person && person.label,
        project: project && project.label,
        todo: todo && todo.label,
        repeat: formatRepeat(repeat),
        snoozed: snoozedUntil && `Snoozed until ${formatAlert(snoozedUntil)}`,
    }).filter(([, text]) => text);

export default function ReminderCard({ reminder, now, actions, onEdit, onOpen, allTags = [] }) {
    const { id, title, priority, status, overdue, tags = [] } = reminder;
    const [isPickingTag, setIsPickingTag] = useState(false);
    const [panel, setPanel] = useState(null);
    const details = detailLines(reminder);
    const toggle = (name) => setPanel(panel === name ? null : name);

    const confirm = (onYes) => (
        <div className="reminder-card-confirm">
            <span>Are you sure?</span>
            <button type="button" className="reminder-card-button" onClick={onYes}>Yes</button>
            <button type="button" className="reminder-card-button" onClick={() => setPanel(null)}>No</button>
        </div>
    );

    const pickTag = async (name) => {
        if (await actions.addTag(id, name)) setIsPickingTag(false);
    };
    const offeredTags = allTags.filter((tag) => !tags.some((own) => own.id === tag.id));

    return (
        <article className="reminder-card">
            <button type="button" className="reminder-card-body" onClick={() => (onOpen || onEdit)(reminder)}>
                <span className="reminder-card-title">
                    <span>{title}</span>
                    {priority === 'high' && <span className="reminder-badge">High priority</span>}
                    {overdue && <span className="reminder-badge reminder-badge--overdue">Overdue</span>}
                </span>
                {details.length > 0 && (
                    <span className="reminder-card-details">
                        {details.map(([field, text]) => <span key={field}>{text}</span>)}
                    </span>
                )}
            </button>
            <div className="reminder-tags">
                {tags.map((tag) => (
                    <span key={tag.id} className="reminder-tag-pill">
                        {tag.name}
                        <button type="button" className="reminder-tag-remove" aria-label={`Remove tag ${tag.name}`} onClick={() => actions.removeTag(id, tag.id)}>x</button>
                    </span>
                ))}
                {!isPickingTag && (
                    <button type="button" className="reminder-card-button reminder-tag-add" onClick={() => setIsPickingTag(true)}>+ Tag</button>
                )}
            </div>
            {isPickingTag && <TagPicker tags={offeredTags} onPick={pickTag} onCancel={() => setIsPickingTag(false)} />}
            {status === 'open' ? (
                <div className="reminder-card-actions">
                    <button type="button" className="reminder-card-button reminder-card-button--done" onClick={() => actions.done(id)}>Done</button>
                    <button type="button" className="reminder-card-button reminder-card-button--dismiss" onClick={() => toggle('dismiss')}>Dismiss</button>
                    <button type="button" className="reminder-card-button reminder-card-button--small" onClick={() => toggle('later')}>Later</button>
                    <button type="button" className="reminder-card-button reminder-card-button--small" onClick={() => onEdit(reminder)}>Edit</button>
                </div>
            ) : (
                <div className="reminder-card-actions">
                    <button type="button" className="reminder-card-button" onClick={() => actions.reopen(id)}>Reopen</button>
                    <button type="button" className="reminder-card-button" onClick={() => toggle('delete')}>Delete</button>
                </div>
            )}
            {panel === 'later' && <LaterChoices now={now} onPick={(iso) => actions.snooze(id, iso)} />}
            {panel === 'dismiss' && confirm(() => actions.dismiss(id))}
            {panel === 'delete' && confirm(() => actions.remove(id))}
        </article>
    );
}
