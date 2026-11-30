import React from 'react';

import { formatAlert, formatDue, formatRepeat } from '../../lib/reminderLabels';
import '../Styling/Reminders.css';

const TRIGGER_LABELS = { arrive: 'Arrive', leave: 'Leave' };

export default function ReminderRow({ reminder, onOpen }) {
    const { title, place, subcategory, person, project, todo, dueDate, dueTime, alertAt, trigger, priority,
        snoozedUntil, repeat, overdue } = reminder;
    const details = Object.entries({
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

    return (
        <li className="reminder-row">
            <button type="button" className="reminder-row-button" onClick={() => onOpen(reminder)}>
                <span className="reminder-row-text">
                    <span className="reminder-title">
                        <span>{title}</span>
                        {priority === 'high' && <span className="reminder-badge">High priority</span>}
                        {overdue && <span className="reminder-badge reminder-badge--overdue">Overdue</span>}
                    </span>
                    {details.length > 0 && (
                        <span className="reminder-details">
                            {details.map(([field, text]) => <span key={field}>{text}</span>)}
                        </span>
                    )}
                </span>
                <span className="row-arrow" aria-hidden="true">&gt;</span>
            </button>
        </li>
    );
}
