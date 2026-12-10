import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';

import { ApiError, api } from '../../lib/api';

import ProjectPage from './ProjectPage';

jest.mock('../../hooks/useIsPhone', () => ({ __esModule: true, default: () => true }));

jest.mock('../../lib/api', () => {
    const actual = jest.requireActual('../../lib/api');

    return {
        ...actual,
        api: { get: jest.fn(), post: jest.fn(), patch: jest.fn(), put: jest.fn(), delete: jest.fn() },
    };
});

const GRAPH = {
    project: { id: 7, title: 'Build a drone', description: 'Layered plan', todoCount: 1, completedTodoCount: 0 },
    layers: [{ id: 10, projectId: 7, title: 'Learning', position: 0 }],
    sequences: [
        { id: 100, projectId: 7, layerId: 10, title: 'Learn aerodynamics', description: null, isBlocked: false, position: 0 },
    ],
    todos: [
        { id: 1000, projectId: 7, sequenceId: 100, text: 'Read about lift', status: 'incomplete', position: 0 },
    ],
};

const OVERVIEW = {
    purpose: 'Ship it',
    purposeUpdatedAt: '2026-01-01T00:00:00.000Z',
    blockers: [],
    frontierSequenceId: null,
    latestNote: null,
    changes: [],
};

// The page asks for the graph, the overview and the notes by path.
const serve = () =>
    api.get.mockImplementation((path) => {
        if (path.endsWith('/overview')) return Promise.resolve(OVERVIEW);
        if (path.endsWith('/thoughts')) return Promise.resolve({ text: '', version: 1, projectTitle: 'Build a drone', updatedAt: null });
        return Promise.resolve(GRAPH);
    });

const Where = () => {
    const { pathname, search } = useLocation();

    return <p data-testid="where">{pathname + search}</p>;
};

const renderPage = (entry = '/projects/7?tab=todos') =>
    render(
        <MemoryRouter initialEntries={['/projects', entry]} initialIndex={1}>
            <Where />
            <Routes>
                <Route path="/projects/:id" element={<ProjectPage />} />
                <Route path="/projects" element={<p>Projects home</p>} />
            </Routes>
        </MemoryRouter>
    );

beforeEach(() => {
    jest.clearAllMocks();
    window.localStorage.clear();
});

describe('ProjectPage on a phone', () => {
    test('renders the title and the phone view without desktop editing parts', async () => {
        api.get.mockResolvedValue(GRAPH);

        const { container } = renderPage();

        expect(await screen.findByRole('heading', { name: 'Build a drone' })).toBeInTheDocument();
        expect(container.querySelector('main')).toHaveClass('project-page--phone');
        expect(screen.getByRole('heading', { name: 'Learn aerodynamics' })).toBeInTheDocument();
        expect(screen.getByText('Read about lift')).toBeInTheDocument();
        expect(screen.queryByRole('region', { name: 'Learning' })).not.toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Unorganized' })).toBeInTheDocument();
        expect(screen.queryByRole('list', { name: 'Unorganized to-dos' })).not.toBeInTheDocument();
        expect(screen.queryByText('Layered plan')).not.toBeInTheDocument();
        expect(screen.queryByDisplayValue('Layered plan')).not.toBeInTheDocument();
        expect(screen.queryByRole('link', { name: '← All projects' })).not.toBeInTheDocument();
    });

    test('shows the loading state', () => {
        api.get.mockReturnValue(new Promise(() => {}));

        renderPage();

        expect(screen.getByRole('status')).toBeInTheDocument();
    });

    test('shows the error state with a retry', async () => {
        api.get.mockRejectedValue(new ApiError('Could not reach the server.', 0));

        renderPage();

        expect(await screen.findByRole('alert')).toHaveTextContent('Could not reach the server.');
        expect(screen.getByRole('button', { name: /try again/i })).toBeInTheDocument();
    });

    test('opens on Overview when the URL has no tab', async () => {
        serve();

        renderPage('/projects/7');

        expect(await screen.findByRole('region', { name: 'Overview' })).toBeInTheDocument();
        expect(screen.queryByText('Read about lift')).not.toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Overview' })).toHaveAttribute('aria-current', 'page');
        expect(screen.getByRole('button', { name: "To-do's" })).not.toHaveAttribute('aria-current');
    });

    test('a tab press puts the tab in the URL and Back returns to the last tab', async () => {
        window.history.replaceState({ idx: 1 }, '');
        serve();
        renderPage('/projects/7');
        await screen.findByRole('region', { name: 'Overview' });

        fireEvent.click(screen.getByRole('button', { name: "To-do's" }));

        expect(screen.getByTestId('where')).toHaveTextContent('/projects/7?tab=todos');
        expect(await screen.findByText('Read about lift')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: "To-do's" })).toHaveAttribute('aria-current', 'page');

        fireEvent.click(screen.getByRole('button', { name: 'Thoughts' }));
        expect(screen.getByTestId('where')).toHaveTextContent('/projects/7?tab=thoughts');
        expect(await screen.findByRole('textbox', { name: 'Project thoughts' })).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: 'Back' }));
        expect(screen.getByTestId('where')).toHaveTextContent('/projects/7?tab=todos');
    });

    test('Back arrow leaves the project when there is no history', async () => {
        window.history.replaceState(null, '');
        api.get.mockResolvedValue(GRAPH);
        render(
            <MemoryRouter initialEntries={['/projects/7?tab=todos']}>
                <Routes>
                    <Route path="/projects/:id" element={<ProjectPage />} />
                    <Route path="/projects" element={<p>Projects home</p>} />
                </Routes>
            </MemoryRouter>
        );
        await screen.findByText('Read about lift');

        fireEvent.click(screen.getByRole('button', { name: 'Back' }));

        expect(screen.getByText('Projects home')).toBeInTheDocument();
    });
});
