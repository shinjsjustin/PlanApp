import React from 'react';

import { changeTimeLabel } from '../../lib/projectTabs';
import { changeLine } from './changeLine';

// `changes` arrives newest first from the server, so it is shown as given.
const RecentChangesCard = ({ changes, now }) => (
    <section className="overview-card overview-card--changes" aria-label="Recent changes">
        <h3 className="overview-card-heading">
            <span>Recent changes</span>
            <span>Today</span>
        </h3>
        {changes.length === 0 ? (
            <p className="overview-empty">No changes yet</p>
        ) : (
            <ul className="overview-blocker-list">
                {changes.map((change) => (
                    <li key={change.id} className="overview-change">
                        <span className="overview-change-time">{changeTimeLabel(change.createdAt, now)}</span>
                        <span className="overview-blocker-title">{changeLine(change)}</span>
                    </li>
                ))}
            </ul>
        )}
    </section>
);

export default RecentChangesCard;
