import React, { useState } from 'react';
import { Link } from 'react-router-dom';

import useBody from '../../hooks/useBody';
import { selectedRoles, toggleSelection } from '../../lib/bodyView';
import FormDialog, { confirmDiscard } from '../AddressBook/FormDialog';
import BodyCard from './BodyCard';
import BodyDiagram from './BodyDiagram';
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

    const openLog = (card) => {
        setDialog({ card, hasFailed: false });
        setIsDirty(false);
    };

    const closeDialog = () => setDialog(null);

    const save = async (payload) => {
        const { card } = dialog;
        const didSucceed = await body.log(card.id, payload);
        // The dialog may have been closed or reopened while the save was running.
        setDialog((current) => {
            if (current?.card !== card) return current;
            return didSucceed ? null : { card, hasFailed: true };
        });
    };

    const requestCancel = () => {
        if (confirmDiscard(isDirty)) closeDialog();
    };

    return (
        <main className="body-page">
            <header className="places-header">
                <h1>Body</h1>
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
                                    onLog={() => openLog(card)}
                                />
                            ))}
                        </ul>
                    )}
                </div>
            )}

            {dialog && (
                <FormDialog
                    title={`Log ${dialog.card.name}`}
                    isDirty={isDirty}
                    error={dialog.hasFailed ? body.error : null}
                    onClose={closeDialog}
                >
                    <LogForm card={dialog.card} onSubmit={save} onCancel={requestCancel} onDirtyChange={setIsDirty} />
                </FormDialog>
            )}
        </main>
    );
};

export default BodyPage;
