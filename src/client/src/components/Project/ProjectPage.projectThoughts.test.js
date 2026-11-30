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

const renderPage = () =>
    render(
        <MemoryRouter initialEntries={['/projects/7?tab=todos']}>
            <Routes>
                <Route path="/projects/:id" element={<ProjectPage />} />
            </Routes>
        </MemoryRouter>
    );

beforeEach(() => {
    jest.clearAllMocks();
    window.localStorage.clear();
    api.get.mockResolvedValue(GRAPH);
});

test('desktop header links to project thoughts and the global Thoughts page', async () => {
    useIsPhone.mockReturnValue(false);
    renderPage();
    await screen.findByRole('heading', { name: 'Build a drone' });
    expect(screen.getByRole('link', { name: 'Project thoughts' }).getAttribute('href')).toBe('/projects/7/thoughts');
    expect(screen.getByRole('link', { name: 'Thoughts' }).getAttribute('href')).toBe('/thoughts');
});

test('phone header links to project thoughts but not the global Thoughts page', async () => {
    useIsPhone.mockReturnValue(true);
    renderPage();
    const heading = await screen.findByRole('heading', { name: 'Build a drone' });
    const link = screen.getByRole('link', { name: 'Project thoughts' });
    expect(link.getAttribute('href')).toBe('/projects/7/thoughts');
    expect(heading.nextElementSibling).toBe(link);
    expect(screen.queryByRole('link', { name: 'Thoughts' })).not.toBeInTheDocument();
});
