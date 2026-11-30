import React, { useEffect, useState } from 'react';

import useReminders from '../../hooks/useReminders';
import useWaiting from '../../hooks/useWaiting';
import usePlaces from '../../hooks/usePlaces';
import { groupByDue } from '../../lib/reminderGroups';
import { todayKey } from '../../lib/dates';
import FormDialog, { confirmDiscard } from '../AddressBook/FormDialog';
import GateRow from './GateRow';
import PushButton from './PushButton';
import ReminderForm from './ReminderForm';
import ReminderRow from './ReminderRow';
import SubcategoryManager from './SubcategoryManager';
import WaitingCardRow from './WaitingCardRow';
import '../Styling/Places.css';
import '../Styling/Reminders.css';
import '../Styling/Waiting.css';

const ALL_PLACES = '';
const NO_PLACE = 'none';
const VIEWS = [
    { value: 'open', label: 'Open' },
    { value: 'snoozed', label: 'Snoozed' },
    { value: 'history', label: 'History' },
];
const SORTS = [
    { value: 'due', label: 'Due' },
    { value: 'place', label: 'Place' },
    { value: 'subcategory', label: 'Subcategory' },
    { value: 'created', label: 'Created' },
];
const DELETE_MESSAGE = 'Delete this reminder?';

const OPEN_PARAM = 'open';
const PLACE_PARAM = 'place';
const NUMERIC = /^\d+$/;

// A tapped place push lands here with ?place=<id>; anything else keeps all places.
const placeFromUrl = () => {
    const value = new URL(window.location.href).searchParams.get(PLACE_PARAM);
    return NUMERIC.test(value) ? value : ALL_PLACES;
};

const toPlaceId = (value) => {
    if (value === ALL_PLACES) return undefined;
    return value === NO_PLACE ? NO_PLACE : Number(value);
};

const RemindersPage = () => {
    const [placeValue, setPlaceValue] = useState(placeFromUrl);
    const [view, setView] = useState('open');
    const [sort, setSort] = useState('due');
    const [dialog, setDialog] = useState(null);
    // The item whose panel is open ({ kind, id }); the panel itself is P2.T4.
    const [, setOpened] = useState(null);
    const [isDirty, setIsDirty] = useState(false);
    const [saveFailed, setSaveFailed] = useState(false);
    const placeId = toPlaceId(placeValue);
    const isSinglePlace = typeof placeId === 'number';
    const places = usePlaces();
    const reminders = useReminders({ placeId, status: view, sort });
    const waiting = useWaiting();

    const closeDialog = () => {
        setDialog(null);
        setIsDirty(false);
        setSaveFailed(false);
    };

    const openDialog = (next) => {
        setDialog(next);
        setIsDirty(false);
        setSaveFailed(false);
    };

    useEffect(() => {
        const url = new URL(window.location.href);
        if (!NUMERIC.test(url.searchParams.get(PLACE_PARAM))) return;
        url.searchParams.delete(PLACE_PARAM);
        window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
    }, []);

    // A tapped push lands here with ?open=<id>; open it once the list has loaded.
    useEffect(() => {
        if (reminders.status !== 'ready') return;
        const url = new URL(window.location.href);
        const target = reminders.reminders.find((item) => String(item.id) === url.searchParams.get(OPEN_PARAM));
        if (!target) return;
        url.searchParams.delete(OPEN_PARAM);
        window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
        openDialog({ kind: 'form', reminder: target });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [reminders.status, reminders.reminders]);

    const finish = async (call) => {
        const didSucceed = await call();
        if (didSucceed) closeDialog();
        else setSaveFailed(true);
        return didSucceed;
    };

    const submitForm = (fields) => finish(() => (
        dialog.reminder ? reminders.edit(dialog.reminder.id, fields) : reminders.add(fields)
    ));

    const requestCancel = () => {
        if (confirmDiscard(isDirty)) closeDialog();
    };

    const confirmDelete = (call) => {
        if (window.confirm(DELETE_MESSAGE)) call();
    };

    const isOpenView = view === 'open';
    const isGrouped = isOpenView && sort === 'due';
    const now = new Date();

    const openItem = (kind) => (item) => setOpened({ kind, id: item.id });

    const openReminder = (target) => {
        openItem('reminder')(target);
        openDialog({ kind: 'form', reminder: target });
    };

    const renderList = (items) => (
        <ul className="reminder-list">
            {items.map((reminder) => (
                <ReminderRow key={reminder.id} reminder={reminder} onOpen={openReminder} />
            ))}
        </ul>
    );

    const hasWaiting = isOpenView && (waiting.gates.length > 0 || waiting.cards.length > 0);

    const dialogError = saveFailed ? reminders.error : null;

    return (
        <main className="reminders-page">
            <header className="places-header">
                <h1>Reminders</h1>
                <button type="button" className="neon-button" onClick={() => openDialog({ kind: 'form', reminder: null })}>
                    + New
                </button>
                <PushButton />
                <a href="/shortcuts" className="neon-button">Shortcuts setup</a>
            </header>

            {reminders.error && <p role="alert" className="places-error">{reminders.error}</p>}
            {waiting.error && <p role="alert" className="places-error">{waiting.error}</p>}

            <div className="reminders-controls">
                <label>
                    Place
                    <select className="place-input" value={placeValue} onChange={(event) => setPlaceValue(event.target.value)}>
                        <option value={ALL_PLACES}>All</option>
                        {places.places.map((place) => (
                            <option key={place.id} value={place.id}>{place.name}</option>
                        ))}
                        <option value={NO_PLACE}>No place</option>
                    </select>
                </label>
                <div className="reminders-views">
                    {VIEWS.map(({ value, label }) => (
                        <button
                            key={value}
                            type="button"
                            className="neon-button"
                            aria-pressed={view === value}
                            onClick={() => setView(value)}
                        >
                            {label}
                        </button>
                    ))}
                </div>
                <label>
                    Sort
                    <select className="place-input" value={sort} onChange={(event) => setSort(event.target.value)}>
                        {SORTS.map(({ value, label }) => (
                            <option key={value} value={value}>{label}</option>
                        ))}
                    </select>
                </label>
            </div>

            {isSinglePlace && <SubcategoryManager placeId={placeId} onChanged={reminders.reload} />}

            {isOpenView && waiting.gates.length > 0 && (
                <section>
                    <h2 className="waiting-heading waiting-heading--gates">GATES</h2>
                    <ul className="waiting-list">
                        {waiting.gates.map((gate) => (
                            <GateRow key={gate.id} gate={gate} now={now} timeZone={waiting.timeZone} onOpen={openItem('gate')} />
                        ))}
                    </ul>
                </section>
            )}
            {isOpenView && waiting.cards.length > 0 && (
                <section>
                    <h2 className="waiting-heading waiting-heading--cards">WAITING ON YOU</h2>
                    <ul className="waiting-list">
                        {waiting.cards.map((card) => (
                            <WaitingCardRow key={card.id} card={card} now={now} onOpen={openItem('card')} />
                        ))}
                    </ul>
                </section>
            )}

            {reminders.status === 'loading' && <p>Loading reminders...</p>}
            {reminders.status === 'ready' && reminders.reminders.length === 0 && !hasWaiting && <p>No reminders here.</p>}
            {reminders.status === 'ready' && reminders.reminders.length > 0 && (
                isGrouped ? groupByDue(reminders.reminders, todayKey()).map((group) => (
                    <section key={group.label}>
                        <h2 className="reminder-group-heading">{group.label}</h2>
                        {renderList(group.reminders)}
                    </section>
                )) : renderList(reminders.reminders)
            )}

            {dialog?.kind === 'form' && (
                <FormDialog
                    title={dialog.reminder ? 'Edit reminder' : 'New reminder'}
                    isDirty={isDirty}
                    error={dialogError}
                    onClose={closeDialog}
                >
                    <ReminderForm
                        reminder={dialog.reminder}
                        saveFailed={saveFailed}
                        onSubmit={submitForm}
                        onCancel={requestCancel}
                        onDelete={dialog.reminder ? () => confirmDelete(() => finish(() => reminders.remove(dialog.reminder.id))) : undefined}
                        onDirtyChange={setIsDirty}
                    />
                </FormDialog>
            )}
        </main>
    );
};

export default RemindersPage;
