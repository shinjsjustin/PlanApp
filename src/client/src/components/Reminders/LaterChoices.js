import React, { useState } from 'react';

import { laterTimes } from '../../lib/waitingLabels';
import '../Styling/Waiting.css';

const LATER_HOUR = 9;

const nineOnDate = (value) => {
    const [year, month, day] = value.split('-').map(Number);
    return new Date(year, month - 1, day, LATER_HOUR).toISOString();
};

// Where Later goes: onPick gets the ISO time to come back at.
export default function LaterChoices({ now, onPick }) {
    const [isPickingDate, setIsPickingDate] = useState(false);
    const times = laterTimes(now);

    return (
        <div className="later-choices">
            <button type="button" className="neon-button" onClick={() => onPick(times.tomorrow)}>Tomorrow</button>
            <button type="button" className="neon-button" onClick={() => onPick(times.nextWeek)}>Next week</button>
            {isPickingDate ? (
                <label>
                    Date
                    <input
                        type="date"
                        className="place-input"
                        onChange={(event) => event.target.value && onPick(nineOnDate(event.target.value))}
                    />
                </label>
            ) : (
                <button type="button" className="neon-button" onClick={() => setIsPickingDate(true)}>Pick a date</button>
            )}
        </div>
    );
}
