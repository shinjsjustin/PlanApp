import React from 'react';

import useProjectThoughts from '../../hooks/useProjectThoughts';
import '../Styling/ProjectThoughts.css';

const MAX_LENGTH = 20000;
const CONFLICT_MESSAGE = 'These thoughts changed somewhere else. Copy anything you need, then reload.';

const statusLabel = (saveState) => {
    if (saveState === 'saving') return 'Saving…';
    if (saveState === 'saved') return 'Saved';
    return 'Not saved';
};

// The project's thoughts editor, shown inline as a tab of the project page.
const ProjectThoughtsTab = ({ projectId }) => {
    const { status, text, saveState, error, setText, reload } = useProjectThoughts(projectId);

    return (
        <section className="project-thoughts-tab" aria-label="Thoughts">
            {status === 'loading' && <p>Loading thoughts…</p>}

            {status === 'error' && (
                <div>
                    <p role="alert" className="project-thoughts-error">{error}</p>
                    <button type="button" className="neon-button" onClick={reload}>Try again</button>
                </div>
            )}

            {status === 'ready' && (
                <>
                    {saveState === 'conflict' && (
                        <div role="alert" className="project-thoughts-error">
                            <p>{CONFLICT_MESSAGE}</p>
                            <button type="button" className="neon-button" onClick={reload}>Reload</button>
                        </div>
                    )}
                    <textarea
                        className="project-thoughts-input"
                        aria-label="Project thoughts"
                        placeholder="Ideas, wishes and fixes for this project…"
                        maxLength={MAX_LENGTH}
                        value={text}
                        onChange={(event) => setText(event.target.value)}
                    />
                    <p role="status" className="project-thoughts-status">
                        {statusLabel(saveState)}
                        {error && saveState === 'error' ? ` ${error}` : ''}
                    </p>
                </>
            )}
        </section>
    );
};

export default ProjectThoughtsTab;
