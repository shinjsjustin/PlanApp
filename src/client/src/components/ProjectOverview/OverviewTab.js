import React from 'react';
import { useParams } from 'react-router-dom';

import BlockersCard from './BlockersCard';
import FrontierNoteCard from './FrontierNoteCard';
import FrontierTodosCard from './FrontierTodosCard';
import RecentChangesCard from './RecentChangesCard';
import PurposeCard from './PurposeCard';
import useProjectMutations from '../../hooks/useProjectMutations';
import useProjectOverview from '../../hooks/useProjectOverview';
import { openTodoCount } from '../../lib/projectTabs';
import { useProjectContext } from '../../state/ProjectContext';
import '../Styling/ProjectOverview.css';

// The Overview tab: purpose, blockers, the Frontier list, changes and latest note.
const OverviewTab = () => {
    const { id } = useParams();
    const { state } = useProjectContext();
    const overview = useProjectOverview(id);
    const { setTodoStatus } = useProjectMutations();
    const { status, data, error, reload } = overview;

    // Ticking changes the shared graph, then the overview reloads so the
    // change log shows it.
    const completeTodo = async (todoId, todoStatus) => {
        await setTodoStatus(todoId, todoStatus);
        await reload();
    };

    if (status === 'loading') {
        return <p className="project-loading" role="status">Loading overview…</p>;
    }

    if (!data) {
        return (
            <div className="project-error">
                <p role="alert">{error}</p>
                <button type="button" onClick={reload}>Try again</button>
            </div>
        );
    }

    return (
        <section className="project-tab-panel overview-tab" aria-label="Overview">
            <p className="overview-summary">
                Project · {openTodoCount(state)} open to-do's · {data.blockers.length} waiting
            </p>
            {error && (
                <div className="project-error">
                    <p role="alert">{error}</p>
                    <button type="button" onClick={reload}>Try again</button>
                </div>
            )}
            <div className="overview-grid">
                <div className="overview-column overview-column--left">
                    <PurposeCard purpose={data.purpose} onSave={overview.setPurpose} />
                    <div className="overview-slot overview-slot--frontier">
                        <FrontierTodosCard
                            state={state}
                            sequenceId={data.frontierSequenceId}
                            onComplete={completeTodo}
                        />
                    </div>
                    <div className="overview-slot overview-slot--note">
                        <FrontierNoteCard note={data.latestNote} now={new Date()} />
                    </div>
                </div>
                <div className="overview-column overview-column--right">
                    <BlockersCard
                        blockers={data.blockers}
                        now={new Date()}
                        onAdd={overview.addBlocker}
                        onEdit={overview.editBlocker}
                        onClear={overview.clearBlocker}
                    />
                    <div className="overview-slot overview-slot--changes">
                        <RecentChangesCard changes={data.changes} now={new Date()} />
                    </div>
                </div>
            </div>
        </section>
    );
};

export default OverviewTab;
