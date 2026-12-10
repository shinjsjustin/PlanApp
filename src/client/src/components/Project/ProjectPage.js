import React, { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';

import Canvas from './Canvas';
import DragDropArea from './DragDropArea';
import InlineDescription from './InlineDescription';
import ThoughtsLink from '../Navigation/ThoughtsLink';
import PlacesLink from '../Navigation/PlacesLink';
import CombinationsLink from '../Navigation/CombinationsLink';
import PhoneProjectView from './PhoneProjectView';
import ProjectTabBar from './ProjectTabBar';
import OverviewTab from '../ProjectOverview/OverviewTab';
import ProjectThoughtsTab from '../ProjectThoughts/ProjectThoughtsTab';
import UnorganizedPanel from './UnorganizedPanel';
import { PlaceOptionsProvider } from '../../hooks/usePlaceOptions';
import useIsPhone from '../../hooks/useIsPhone';
import useProjectGraph from '../../hooks/useProjectGraph';
import useSequenceSpotlight from '../../hooks/useSequenceSpotlight';
import { tabOf } from '../../lib/projectTabs';
import { PROJECT_STATUS } from '../../state/projectReducer';
import { ProjectProvider } from '../../state/ProjectContext';
import '../Styling/Project.css';
import '../Styling/ProjectPhone.css';
import '../Styling/SequenceCard.css';
import '../Styling/Todos.css';

// One project: the layered canvas, with the unorganized panel floating over it.
//
// The canvas is the page. It scrolls with the page and nothing inside it scrolls
// on its own, so there is one scrollbar and one place the wheel goes; the panel
// is an overlay pinned to the viewport rather than a column that would split the
// page in two.
//
// The whole graph arrives in a single request, so there is one loading state and
// one failure state for the page rather than one per collection. A failed load
// keeps a retry on screen instead of showing an empty canvas that looks like an
// empty project (spec section 5).

// On phone the To-do's view is pinned to one screen and scrolls inside itself.
// Overview and Thoughts are long pages, so they scroll with the document instead.
export const projectPageClass = (isPhone, tab) => {
    if (!isPhone) return 'project-page';
    if (tab === 'todos') return 'project-page project-page--phone';
    return 'project-page project-page--phone project-page--phone-scroll';
};

const ProjectPage = () => {
    const { id } = useParams();
    const isPhone = useIsPhone();
    const navigate = useNavigate();
    const [searchParams, setSearchParams] = useSearchParams();
    const tab = tabOf(searchParams);
    // Read ?sequence= once: the spotlight strips it from the URL before the graph
    // loads, and the phone view still needs it to open on that sequence.
    const [requestedSequenceId] = useState(() => {
        const id = Number(searchParams.get('sequence'));
        return Number.isInteger(id) && id > 0 ? id : null;
    });
    const graph = useProjectGraph(id);
    const { state, reload, dismissActionError } = graph;

    // Arriving from the calendar's "where did this come from?". The wait starts
    // from the graph being ready, because there is no card to flash before then.
    const highlightedSequenceId = useSequenceSpotlight(
        state.status === PROJECT_STATUS.ready
    );

    // Push, not replace, so the browser's back button returns to the last tab.
    const selectTab = (next) => setSearchParams({ tab: next });
    // React Router writes idx > 0 once an in-app page exists to return to.
    const goBack = () =>
        window.history.state?.idx > 0 ? navigate(-1) : navigate('/projects');
    const hasDecks = state.project?.hasDecks === true;
    const isReady = state.status === PROJECT_STATUS.ready;

    return (
        <main className={projectPageClass(isPhone, tab)}>
            <header className="project-header">
                {isPhone ? (
                    <>
                        <button type="button" className="project-back" aria-label="Back" onClick={goBack}>‹</button>
                        <ThoughtsLink />
                        <PlacesLink />
                    </>
                ) : (
                    <nav className="project-nav" aria-label="Project">
                        <Link className="neon-button" to="/projects">← All projects</Link>
                        <ThoughtsLink />
                        <PlacesLink />
                        {hasDecks && <CombinationsLink projectId={id} />}
                    </nav>
                )}
                {state.project && <h1>{state.project.title}</h1>}
                {isPhone && hasDecks && <CombinationsLink projectId={id} />}
                {!isPhone && state.status === PROJECT_STATUS.ready && (
                    <ProjectProvider value={graph}>
                        <InlineDescription key={id} value={state.project.description} />
                    </ProjectProvider>
                )}
            </header>

            {/* The toast stays mounted and toggles `hidden` rather than being
                conditionally rendered. A live region inserted into the DOM
                already holding its message is not reliably announced; one that
                is already there when the text changes is. */}
            <div className="project-toast" role="alert" hidden={!state.actionError}>
                <p>{state.actionError}</p>
                <button type="button" onClick={dismissActionError} aria-label="Dismiss error">
                    Dismiss
                </button>
            </div>

            {(state.status === PROJECT_STATUS.idle ||
                state.status === PROJECT_STATUS.loading) && (
                <p className="project-loading" role="status" aria-label="Loading project">
                    Loading project…
                </p>
            )}

            {state.status === PROJECT_STATUS.error && (
                <div className="project-error">
                    <p role="alert">{state.loadError}</p>
                    <button type="button" onClick={reload}>
                        Try again
                    </button>
                </div>
            )}

            {tab === 'overview' && isReady && (
                <ProjectProvider value={graph}>
                    <OverviewTab />
                </ProjectProvider>
            )}

            {tab === 'thoughts' && isReady && <ProjectThoughtsTab projectId={id} />}

            {isPhone && tab === 'todos' && isReady && (
                <ProjectProvider value={graph}>
                    <PlaceOptionsProvider>
                        <PhoneProjectView requestedSequenceId={requestedSequenceId} />
                    </PlaceOptionsProvider>
                </ProjectProvider>
            )}

            {!isPhone && tab === 'todos' && isReady && (
                <ProjectProvider value={graph}>
                    <PlaceOptionsProvider>
                        <DragDropArea>
                            <div className="project-body">
                                <UnorganizedPanel />
                                <Canvas highlightedSequenceId={highlightedSequenceId} />
                            </div>
                        </DragDropArea>
                    </PlaceOptionsProvider>
                </ProjectProvider>
            )}

            <ProjectTabBar activeTab={tab} onSelect={selectTab} />
        </main>
    );
};

export default ProjectPage;
