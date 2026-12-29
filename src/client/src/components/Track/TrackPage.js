import React, { useState } from 'react';
import { DndContext, PointerSensor, useSensor, useSensors } from '@dnd-kit/core';

import useTrack from '../../hooks/useTrack';
import { dropIntent } from '../../lib/trackDeadline';
import GoogleConnectButton from '../Google/GoogleConnectButton';
import LivedLink from '../Navigation/LivedLink';
import BodyLink from '../Navigation/BodyLink';
import DeadlineDialog from './DeadlineDialog';
import TrackTimeline from './TrackTimeline';
import TrackTray from './TrackTray';
import '../Styling/Chores.css';
import '../Styling/Track.css';

// Same threshold as the project drag area, so a tap on Track or a button is not a drag.
const POINTER_ACTIVATION_DISTANCE_PX = 5;
const POINTER_SENSOR_OPTIONS = { activationConstraint: { distance: POINTER_ACTIVATION_DISTANCE_PX } };

export default function TrackPage() {
    const { status, today, tray, items, error, track, move, remove, done } = useTrack();
    const [pending, setPending] = useState(null);
    const sensors = useSensors(useSensor(PointerSensor, POINTER_SENSOR_OPTIONS));

    const askToTrack = (entry) => setPending({ kind: 'track', todoId: entry.todoId, title: entry.text });

    const handleDragEnd = ({ active, over }) => {
        const intent = dropIntent(active.id, over?.id ?? null);
        const entry = intent && tray.find((candidate) => candidate.todoId === intent.todoId);
        if (entry) askToTrack(entry);
    };

    const save = async (deadline) => {
        const request = pending;
        setPending(null);
        if (request.kind === 'track') await track(request.todoId, deadline);
        else await move(request.id, deadline);
    };

    return (
        <main className="chores-page track-page">
            <header className="track-header">
                <h1>Track</h1>
                <GoogleConnectButton />
                <LivedLink />
                <BodyLink />
            </header>
            {error && <p className="track-error" role="alert">{error}</p>}
            {status === 'loading' && <p className="chore-timeline-empty">Loading</p>}
            {status !== 'loading' && today && (
                <DndContext sensors={sensors} onDragEnd={handleDragEnd}>
                    <TrackTray tray={tray} onTrack={askToTrack} />
                    <TrackTimeline
                        items={items}
                        today={today}
                        onDone={(item) => done(item.id)}
                        onChangeDeadline={(item) => setPending({ kind: 'move', id: item.id, title: item.text, initial: item.dueDate })}
                        onRemove={(item) => remove(item.id)}
                    />
                </DndContext>
            )}
            {pending && (
                <DeadlineDialog
                    title={pending.title}
                    today={today}
                    initial={pending.initial}
                    onSave={save}
                    onCancel={() => setPending(null)}
                />
            )}
        </main>
    );
}
