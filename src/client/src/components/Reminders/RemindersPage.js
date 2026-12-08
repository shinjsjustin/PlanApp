import React, { useCallback, useState } from 'react';

import useWaiting from '../../hooks/useWaiting';
import useIsNarrow from '../../hooks/useIsNarrow';
import { filterByTag, tagBarItems, tagsInUse } from '../../lib/reminderTags';
import { filterCards } from '../../lib/waitingCards';
import Toast from '../Combinations/Toast';
import FormDialog, { confirmDiscard } from '../AddressBook/FormDialog';
import GatePanel from './GatePanel';
import GateRow from './GateRow';
import NewCardForm from './NewCardForm';
import PushButton from './PushButton';
import RemindersMenu from './RemindersMenu';
import TrayBar from './TrayBar';
import WaitingCard from './WaitingCard';
import '../Styling/Places.css';
import '../Styling/Reminders.css';
import '../Styling/Waiting.css';

const RemindersPage = () => {
    const waiting = useWaiting();
    const isNarrow = useIsNarrow();
    const [isFormOpen, setIsFormOpen] = useState(false);
    const [isDirty, setIsDirty] = useState(false);
    const [saveFailed, setSaveFailed] = useState(false);
    // The gate whose panel is open.
    const [openedGateId, setOpenedGateId] = useState(null);
    const [chosenTagId, setChosenTagId] = useState(null);
    const [search, setSearch] = useState('');
    const [toast, setToast] = useState('');

    const openForm = () => {
        setIsFormOpen(true);
        setIsDirty(false);
        setSaveFailed(false);
    };
    const closeForm = () => setIsFormOpen(false);
    const requestCancel = () => {
        if (confirmDiscard(isDirty)) closeForm();
    };

    const submitForm = async (fields) => {
        try {
            await waiting.create(fields);
            closeForm();
        } catch (err) {
            setSaveFailed(true);
        }
    };

    // The hook reloads on window focus; a closed gate needs the same refresh.
    const reloadWaiting = () => window.dispatchEvent(new Event('focus'));
    const closePanel = useCallback(() => setOpenedGateId(null), []);
    const clearToast = useCallback(() => setToast(''), []);

    // On phone the card is gone once done, so say what happened. A failure rejects and skips the toast.
    const done = async (cardId) => {
        await waiting.done(cardId);
        if (isNarrow) setToast('Marked done');
    };

    const now = new Date();
    const openedGate = waiting.gates.find((gate) => gate.id === openedGateId);
    const allTags = tagsInUse(waiting.cards);
    const tagItems = tagBarItems(waiting.cards);
    // A tag that no longer appears can't filter anything.
    const chosenKey = tagItems.some((item) => item.key === chosenTagId) ? chosenTagId : null;
    const shownCards = filterCards(waiting.cards, { tagKey: chosenKey, search });
    const hasTray = waiting.tray.lines.length > 0 || Boolean(waiting.tray.lastBatch);

    return (
        <main className={hasTray ? 'reminders-page reminders-page--tray' : 'reminders-page'}>
            <header className="places-header">
                <h1>Reminders</h1>
                <label>
                    Search
                    <input className="place-input" type="search" value={search} onChange={(event) => setSearch(event.target.value)} />
                </label>
                {isNarrow && <RemindersMenu />}
                <button type="button" className="neon-button reminders-new" onClick={openForm}>+ New</button>
                {!isNarrow && <PushButton />}
                {!isNarrow && <a href="/shortcuts" className="neon-button">Shortcuts setup</a>}
            </header>

            {waiting.error && <p role="alert" className="places-error">{waiting.error}</p>}

            <div className="reminders-layout">
                <div className="reminders-main">
                    {waiting.gates.length > 0 && (
                        <section className="reminders-band-cell">
                            <h2 className="waiting-heading waiting-heading--gates">GATES</h2>
                            <ul className="waiting-list">
                                {waiting.gates.map((gate) => (
                                    <GateRow key={gate.id} gate={gate} now={now} timeZone={waiting.timeZone} onOpen={() => setOpenedGateId(gate.id)} />
                                ))}
                            </ul>
                        </section>
                    )}
                    {waiting.cards.length > 0 && (
                        <section className="reminders-band-cell">
                            <h2 className="waiting-heading waiting-heading--cards">WAITING ON YOU</h2>
                            {allTags.length > 0 && (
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
                            )}
                            <ul className="waiting-list">
                                {shownCards.map((card) => (
                                    <WaitingCard
                                        key={card.id}
                                        card={card}
                                        now={now}
                                        allTags={allTags}
                                        onDone={done}
                                        onReply={waiting.reply}
                                        onLater={waiting.later}
                                        onTag={waiting.addTag}
                                        onUntag={waiting.removeTag}
                                    />
                                ))}
                            </ul>
                        </section>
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
            </div>

            <Toast message={toast} onClear={clearToast} />

            <TrayBar tray={waiting.tray} timeZone={waiting.timeZone} now={now} onUndo={waiting.undo} onSend={waiting.send} />

            {isFormOpen && (
                <FormDialog title="New card" isDirty={isDirty} onClose={closeForm}>
                    <NewCardForm
                        allTags={allTags}
                        saveFailed={saveFailed}
                        onSubmit={submitForm}
                        onCancel={requestCancel}
                        onDirtyChange={setIsDirty}
                    />
                </FormDialog>
            )}
        </main>
    );
};

export default RemindersPage;
