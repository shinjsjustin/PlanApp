import React, { useCallback, useEffect, useState } from 'react';

import useReminders from '../../hooks/useReminders';
import useWaiting from '../../hooks/useWaiting';
import useIsNarrow from '../../hooks/useIsNarrow';
import usePlaces from '../../hooks/usePlaces';
import { firstLane, lanesByDue, waitingCardsShown } from '../../lib/reminderGroups';
import { filterByTag, NO_TAG, tagBarItems, tagsInUse } from '../../lib/reminderTags';
import { todayKey } from '../../lib/dates';
import Toast from '../Combinations/Toast';
import FormDialog, { confirmDiscard } from '../AddressBook/FormDialog';
import GatePanel from './GatePanel';
import GateRow from './GateRow';
import PushButton from './PushButton';
import RemindersMenu from './RemindersMenu';
import ReminderForm from './ReminderForm';
import ReminderCard from './ReminderCard';
import ReminderSheet from './ReminderSheet';
import SubcategoryManager from './SubcategoryManager';
import TrayBar from './TrayBar';
import WaitingCard from './WaitingCard';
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
    // The item whose panel is open ({ kind, id }).
    const [opened, setOpened] = useState(null);
    const [isDirty, setIsDirty] = useState(false);
    const [saveFailed, setSaveFailed] = useState(false);
    const placeId = toPlaceId(placeValue);
    const isSinglePlace = typeof placeId === 'number';
    const places = usePlaces();
    const reminders = useReminders({ placeId, status: view, sort });
    const waiting = useWaiting();
    const isNarrow = useIsNarrow();
    const [laneChoice, setLaneChoice] = useState(null);
    const [areCardsExpanded, setAreCardsExpanded] = useState(false);
    const [chosenTagId, setChosenTagId] = useState(null);
    const [toast, setToast] = useState('');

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
    const now = new Date();

    const openItem = (kind) => (item) => setOpened({ kind, id: item.id });

    // The hook reloads on window focus; a closed gate needs the same refresh.
    const reloadWaiting = () => window.dispatchEvent(new Event('focus'));

    const closePanel = useCallback(() => setOpened(null), []);
    const clearToast = useCallback(() => setToast(''), []);

    // On phone the card is gone once acted on, so say what happened.
    const withToast = (call, message) => async (id) => {
        const didSucceed = await call(id);
        if (didSucceed && isNarrow) setToast(message);
        return didSucceed;
    };
    const cardActions = {
        ...reminders,
        done: withToast(reminders.done, 'Marked done'),
        dismiss: withToast(reminders.dismiss, 'Dismissed'),
    };

    const editReminder = (target) => {
        openDialog({ kind: 'form', reminder: target });
    };

    const openedGate = opened?.kind === 'gate' ? waiting.gates.find((g) => g.id === opened.id) : null;

    const openedReminder = opened?.kind === 'reminder' ? reminders.reminders.find((r) => r.id === opened.id) : null;

    const editFromSheet = (target) => {
        closePanel();
        editReminder(target);
    };

    const renderCards = (items) => (
        <ul className="reminder-list">
            {items.map((reminder) => (
                <li key={reminder.id}>
                    <ReminderCard reminder={reminder} now={now} actions={cardActions} onEdit={editReminder} onOpen={isNarrow ? openItem('reminder') : undefined} allTags={allTags} />
                </li>
            ))}
        </ul>
    );

    const allTags = tagsInUse(reminders.reminders);
    // A tag that no longer appears in the list can't filter anything.
    const tagItems = tagBarItems(reminders.reminders);
    const chosenItem = tagItems.find((item) => item.key === chosenTagId) || tagItems[0];
    const chosenKey = chosenItem.key;
    const filtered = filterByTag(reminders.reminders, chosenKey);
    const lanes = lanesByDue(filtered, todayKey());
    const activeLane = laneChoice || firstLane(lanes);
    const shownLanes = isNarrow ? lanes.filter((lane) => lane.label === activeLane) : lanes;
    const { shown: shownCards, hiddenCount: hiddenCardCount } = waitingCardsShown(waiting.cards, isNarrow, areCardsExpanded);

    const hasWaiting = isOpenView && (waiting.gates.length > 0 || waiting.cards.length > 0);

    const hasTray = waiting.tray.lines.length > 0 || Boolean(waiting.tray.lastBatch);

    const tagsBar = isOpenView && allTags.length > 0 && (
        <div className="reminders-tags-bar" role="group" aria-label="Tags">
            {tagItems.map((item) => (
                <button
                    key={String(item.key)}
                    type="button"
                    className="neon-button"
                    aria-pressed={item.key === chosenKey}
                    onClick={() => setChosenTagId(item.key === chosenKey ? null : item.key)}
                >
                    {`${item.label} (${item.count})`}
                </button>
            ))}
        </div>
    );

    const dialogError = saveFailed ? reminders.error : null;

    return (
        <main className={hasTray ? 'reminders-page reminders-page--tray' : 'reminders-page'}>
            <header className="places-header">
                <h1>Reminders</h1>
                {isNarrow && (
                    <RemindersMenu
                        places={places.places}
                        placeValue={placeValue}
                        sort={sort}
                        sorts={SORTS}
                        allPlaces={ALL_PLACES}
                        noPlace={NO_PLACE}
                        onView={setView}
                        onPlace={setPlaceValue}
                        onSort={setSort}
                    />
                )}
                <button type="button" className="neon-button reminders-new" onClick={() => openDialog({ kind: 'form', reminder: null })}>
                    + New
                </button>
                {!isNarrow && <PushButton />}
                {!isNarrow && <a href="/shortcuts" className="neon-button">Shortcuts setup</a>}
            </header>

            {reminders.error && <p role="alert" className="places-error">{reminders.error}</p>}
            {waiting.error && <p role="alert" className="places-error">{waiting.error}</p>}

            <div className="reminders-layout">
                <div className="reminders-main">
                {isNarrow && !isOpenView && (
                    <button type="button" className="neon-button" onClick={() => setView('open')}>
                        Back to Open
                    </button>
                )}
                {isNarrow && tagsBar}
                {!isNarrow && (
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
                )}
                {!isNarrow && tagsBar}

                {isSinglePlace && <SubcategoryManager placeId={placeId} onChanged={reminders.reload} />}

                {hasWaiting && (
                    <div className="reminders-band">
                        {waiting.gates.length > 0 && (
                            <section className="reminders-band-cell">
                                <h2 className="waiting-heading waiting-heading--gates">GATES</h2>
                                <ul className="waiting-list">
                                    {waiting.gates.map((gate) => (
                                        <GateRow key={gate.id} gate={gate} now={now} timeZone={waiting.timeZone} onOpen={openItem('gate')} />
                                    ))}
                                </ul>
                            </section>
                        )}
                        {waiting.cards.length > 0 && (
                            <section className="reminders-band-cell">
                                <h2 className="waiting-heading waiting-heading--cards">WAITING ON YOU</h2>
                                <ul className="waiting-list">
                                    {shownCards.map((card) => (
                                        <WaitingCard
                                            key={card.id}
                                            card={card}
                                            now={now}
                                            onDone={waiting.done}
                                            onReply={waiting.reply}
                                            onLater={waiting.later}
                                        />
                                    ))}
                                </ul>
                                {(hiddenCardCount > 0 || areCardsExpanded) && (
                                    <button type="button" className="neon-button" onClick={() => setAreCardsExpanded(!areCardsExpanded)}>
                                        {areCardsExpanded ? 'Show fewer' : (isNarrow ? 'See all' : `Show ${hiddenCardCount} more`)}
                                    </button>
                                )}
                            </section>
                        )}
                    </div>
                )}

                {reminders.status === 'loading' && <p>Loading reminders...</p>}
                {reminders.status === 'ready' && isOpenView && (
                    <>
                        {chosenKey !== null && (
                            <p className="reminders-filter-note">
                                {`Showing ${filtered.length} of ${reminders.reminders.length} ${chosenKey === NO_TAG ? 'with no tag' : `tagged ${chosenItem.label}`}`}
                                <button type="button" className="neon-button" onClick={() => setChosenTagId(null)}>Clear filter</button>
                            </p>
                        )}
                        {isNarrow && (
                            <div className="reminders-lane-switch">
                                {lanes.map((lane) => (
                                    <button
                                        key={lane.label}
                                        type="button"
                                        className="neon-button"
                                        aria-pressed={lane.label === activeLane}
                                        onClick={() => setLaneChoice(lane.label)}
                                    >
                                        {`${lane.label} (${lane.count})`}
                                    </button>
                                ))}
                            </div>
                        )}
                        <div className="reminders-lanes">
                            {shownLanes.map((lane) => (
                                <section key={lane.label} className="reminders-lane">
                                    <h2 className="reminder-group-heading">{`${lane.label} (${lane.count})`}</h2>
                                    {lane.count > 0 ? renderCards(lane.reminders) : <p className="reminders-lane-empty">Nothing here</p>}
                                </section>
                            ))}
                        </div>
                    </>
                )}
                {reminders.status === 'ready' && !isOpenView && (
                    reminders.reminders.length > 0 ? renderCards(reminders.reminders) : <p className="reminders-lane-empty">No reminders here.</p>
                )}

                </div>
                {openedGate && (
                    <GatePanel
                        key={openedGate.id}
                        gate={openedGate}
                        now={now}
                        timeZone={waiting.timeZone}
                        onPress={waiting.press}
                        onClosed={reloadWaiting}
                        onClose={closePanel}
                    />
                )}
                {openedReminder && (
                    <ReminderSheet
                        key={openedReminder.id}
                        reminder={openedReminder}
                        now={now}
                        actions={cardActions}
                        allTags={allTags}
                        onEdit={editFromSheet}
                        onClose={closePanel}
                    />
                )}
            </div>

            <Toast message={toast} onClear={clearToast} />

            <TrayBar tray={waiting.tray} timeZone={waiting.timeZone} now={now} onUndo={waiting.undo} onSend={waiting.send} />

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
