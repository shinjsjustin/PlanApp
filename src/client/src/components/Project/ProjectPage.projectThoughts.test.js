import React from 'react';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

import { api } from '../../lib/api';
import useIsPhone from '../../hooks/useIsPhone';

import ProjectPage from './ProjectPage';

jest.mock('../../hooks/useIsPhone');

jest.mock('../../lib/api', () => {
    const actual = jest.requireActual('../../lib/api');

    return {
        ...actual,
        api: { get: jest.fn(), post: jest.fn(), patch: jest.fn(), put: jest.fn(), delete: jest.fn() },
    };
});

const GRAPH = {
    project: { id: 7, title: 'Build a drone', description: 'Layered plan', todoCount: 0, completedTodoCount: 0 },
    layers: [],
    sequences: [],
    todos: [],
};

const THOUGHTS = { text: 'my ideas', version: 1, projectTitle: 'Build a drone', updatedAt: null };

const renderPage = (entry) =>
    render(
        <MemoryRouter initialEntries={[entry]}>
            <Routes>
                <Route path="/projects/:id" element={<ProjectPage />} />
            </Routes>
        </MemoryRouter>
    );

beforeEach(() => {
    jest.clearAllMocks();
    window.localStorage.clear();
    api.get.mockImplementation((path) =>
        Promise.resolve(path.endsWith('/thoughts') ? THOUGHTS : GRAPH)
    );
});

test.each([
    ['desktop', false, '/projects/7?tab=thoughts'],
    ['phone', true, '/projects/7?tab=thoughts'],
    ['an old notes link', false, '/projects/7?tab=notes'],
])('the Thoughts tab shows the thoughts editor on %s', async (_label, isPhone, entry) => {
    useIsPhone.mockReturnValue(isPhone);
    renderPage(entry);
    expect(await screen.findByRole('textbox', { name: 'Project thoughts' })).toHaveValue('my ideas');
    expect(api.get).toHaveBeenCalledWith('/projects/7/thoughts');
});

test('the header no longer links to a separate project thoughts page', async () => {
    useIsPhone.mockReturnValue(false);
    renderPage('/projects/7?tab=todos');
    await screen.findByRole('heading', { name: 'Build a drone' });
    expect(screen.queryByRole('link', { name: 'Project thoughts' })).not.toBeInTheDocument();
});
