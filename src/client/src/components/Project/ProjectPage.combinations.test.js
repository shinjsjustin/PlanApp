import React from 'react';
import { cleanup, render, screen, within } from '@testing-library/react';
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

const graphWith = (extra) => ({
    project: { id: 7, title: 'Build a drone', description: 'Layered plan', todoCount: 0, completedTodoCount: 0, ...extra },
    layers: [],
    sequences: [],
    todos: [],
});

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
});

const load = async (extra, isPhone) => {
    api.get.mockResolvedValue(graphWith(extra));
    useIsPhone.mockReturnValue(isPhone);
    renderPage();
    await screen.findByRole('heading', { name: 'Build a drone' });
};

test('desktop Project nav links to the project combinations when the project has decks', async () => {
    await load({ hasDecks: true }, false);
    const nav = screen.getByRole('navigation', { name: 'Project' });
    expect(within(nav).getByRole('link', { name: 'Combinations' }).getAttribute('href')).toBe('/combinations?project=7');
});

test('phone links to the project combinations right after Project thoughts when the project has decks', async () => {
    await load({ hasDecks: true }, true);
    const thoughts = screen.getByRole('link', { name: 'Project thoughts' });
    const link = screen.getByRole('link', { name: 'Combinations' });
    expect(link.getAttribute('href')).toBe('/combinations?project=7');
    expect(thoughts.nextElementSibling).toBe(link);
});

test.each([
    ['false', { hasDecks: false }],
    ['missing', {}],
])('no Combinations link on desktop or phone when hasDecks is %s', async (_label, extra) => {
    await load(extra, false);
    expect(screen.queryByRole('link', { name: 'Combinations' })).toBeNull();
    cleanup();
    await load(extra, true);
    expect(screen.queryByRole('link', { name: 'Combinations' })).toBeNull();
});
