import React, { useState } from 'react';
import { Link } from 'react-router-dom';

import useBody from '../../hooks/useBody';
import { selectedRoles, toggleSelection } from '../../lib/bodyView';
import FormDialog, { confirmDiscard } from '../AddressBook/FormDialog';
import ArchivedCards from './ArchivedCards';
import BodyCard from './BodyCard';
import BodyDiagram from './BodyDiagram';
import CardForm from './CardForm';
import EntryHistory from './EntryHistory';
import LogForm from './LogForm';
import MusclePanel from './MusclePanel';
import '../Styling/Places.css';
import '../Styling/Body.css';

const BodyPage = () => {
    const body = useBody();
    const [selection, setSelection] = useState(null);
    const [dialog, setDialog] = useState(null);
    const [isDirty, setIsDirty] = useState(false);
    // A failed reload keeps the last good data on screen.
    const hasData = body.today !== null;

    const pick = (next) => setSelection((current) => toggleSelection(current, next));

    const openDialog = (kind, card) => {
        setDialog({ kind, card, hasFailed: false });
        setIsDirty(false);
    };

    const closeDialog = () => setDialog(null);

    const settle = async (action) => {
        const opened = dialog;
        const didSucceed = await action();
        // The dialog may have been closed or reopened while the save was running.
        setDialog((current) => {
            if (current !== opened) return current;
            return didSucceed ? null : { ...opened, hasFailed: true };
        });
    };

    const saveLog = (payload) => settle(() => body.log(dialog.card.id, payload));
    const saveCard = (payload) => settle(
        () => (dialog.card ? body.editCard(dialog.card.id, payload) : body.addCard(payload)),
    );
    const archiveCard = () => settle(() => body.archive(dialog.card.id));

    const requestCancel = () => {
        if (confirmDiscard(isDirty)) closeDialog();
    };

    return (
        <main className="body-page">
            <header className="places-header">
                <h1>Body</h1>
                {hasData && (
                    <button type="button" className="neon-button body-new" onClick={() => openDialog('card', null)}>
                        New card
                    </button>
                )}
                <Link className="neon-button body-back" to="/track">Back to Track</Link>
            </header>

            {body.error && <p role="alert" className="places-error">{body.error}</p>}
            {body.status === 'loading' && <p>Loading body...</p>}

            {hasData && (
                <div className="body-layout">
                    <div className="body-stage">
                        <BodyDiagram
                            areas={body.areas}
                            roles={selectedRoles(selection, body.cards)}
                            onPick={(area) => pick({ kind: 'area', area })}
                        />
                        <MusclePanel
                            areas={body.areas}
                            cards={body.cards}
                            selection={selection}
                            onPickArea={(area) => setSelection(area ? { kind: 'area', area } : null)}
                        />
                    </div>

                    <div>
                        {body.cards.length === 0 ? (
                            <div className="body-empty">
                                <p>No cards yet.</p>
                                <button type="button" className="neon-button" onClick={body.seed}>
                                    Load starter cards
                                </button>
                            </div>
                        ) : (
                            <ul className="body-cards">
                                {body.cards.map((card) => (
                                    <BodyCard
                                        key={card.id}
                                        card={card}
                                        isPicked={selection?.kind === 'card' && selection.id === card.id}
                                        onPick={() => pick({ kind: 'card', id: card.id })}
                                        onLog={() => openDialog('log', card)}
                                        onHistory={() => openDialog('history', card)}
                                        onEdit={() => openDialog('card', card)}
                                    />
                                ))}
                            </ul>
                        )}
                        <ArchivedCards
                            cards={body.archived}
                            onRestore={(card) => body.restore(card.id)}
                            onHistory={(card) => openDialog('history', card)}
                        />
                    </div>
                </div>
            )}

            {dialog?.kind === 'history' && (
                <FormDialog title={`History: ${dialog.card.name}`} isDirty={isDirty} onClose={closeDialog}>
                    <EntryHistory
                        // The reloaded card carries the last numbers a new entry starts from.
                        card={body.cards.find(({ id }) => id === dialog.card.id) ?? dialog.card}
                        today={body.today}
                        onChanged={body.reload}
                        onDirtyChange={setIsDirty}
                    />
                </FormDialog>
            )}

            {dialog?.kind === 'log' && (
                <FormDialog
                    title={`Log ${dialog.card.name}`}
                    isDirty={isDirty}
                    error={dialog.hasFailed ? body.error : null}
                    onClose={closeDialog}
                >
                    <LogForm card={dialog.card} onSubmit={saveLog} onCancel={requestCancel} onDirtyChange={setIsDirty} />
                </FormDialog>
            )}

            {dialog?.kind === 'card' && (
                <FormDialog
                    title={dialog.card ? `Edit ${dialog.card.name}` : 'New card'}
                    isDirty={isDirty}
                    onClose={closeDialog}
                >
                    <CardForm
                        card={dialog.card}
                        areas={body.areas}
                        error={dialog.hasFailed ? body.error : null}
                        onSubmit={saveCard}
                        onArchive={archiveCard}
                        onCancel={requestCancel}
                        onDirtyChange={setIsDirty}
                    />
                </FormDialog>
            )}
        </main>
    );
};

export default BodyPage;
