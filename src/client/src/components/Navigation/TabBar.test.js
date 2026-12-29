import React from 'react';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom';
import TabBar, { TAB_PATHS } from './TabBar';
import useIsPhone from '../../hooks/useIsPhone';

jest.mock('../../hooks/useIsPhone');

const Where = () => <div data-testid="where">{useLocation().pathname}</div>;

const renderAt = (path) =>
    render(
        <MemoryRouter initialEntries={[path]}>
            <Routes><Route path="*" element={<Where />} /></Routes>
            <TabBar />
        </MemoryRouter>
    );

beforeEach(() => {
    useIsPhone.mockReturnValue(true);
    localStorage.setItem('token', 't');
});
afterEach(() => localStorage.clear());

describe('TabBar', () => {
    it.each(['/projects', '/track', '/thoughts', '/lived'])('shows tabs and no Back on %s', (path) => {
        renderAt(path);
        expect(screen.getByRole('link', { name: 'Home' })).toBeInTheDocument();
        expect(screen.getByRole('link', { name: 'Track' })).toBeInTheDocument();
        expect(screen.getByRole('link', { name: 'Thoughts' })).toHaveAttribute('href', '/thoughts');
        expect(screen.queryByRole('button', { name: 'Back' })).toBeNull();
    });

    it('shows six tabs in order on /chores', () => {
        renderAt('/chores');
        const names = screen.getAllByRole('link').map((l) => l.textContent);
        expect(names).toEqual(['Home', 'Waiting', 'Track', 'Thoughts', 'Chores', 'Address Book']);
        expect(screen.getByRole('link', { name: 'Chores' })).toHaveAttribute('href', '/chores');
    });

    it('shows the same six tabs in order on /body', () => {
        renderAt('/body');
        const names = screen.queryAllByRole('link').map((l) => l.textContent);
        expect(names).toEqual(['Home', 'Waiting', 'Track', 'Thoughts', 'Chores', 'Address Book']);
    });

    it('keeps /waiting as a tab path and drops /reminders', () => {
        expect(TAB_PATHS).toContain('/waiting');
        expect(TAB_PATHS).not.toContain('/reminders');
    });

    it('has /track and /lived as tab paths, not /calendar', () => {
        expect(TAB_PATHS).toEqual(expect.arrayContaining(['/track', '/lived']));
        expect(TAB_PATHS).not.toContain('/calendar');
    });

    it('drops /rhythm from the tab paths', () => {
        expect(TAB_PATHS).not.toContain('/rhythm');
    });

    it('renders nothing on /projects/7, the project has its own bar', () => {
        renderAt('/projects/7');
        expect(screen.queryByRole('navigation')).toBeNull();
        expect(screen.queryByRole('button', { name: 'Back' })).toBeNull();
    });

    it('renders nothing when not a phone', () => {
        useIsPhone.mockReturnValue(false);
        renderAt('/projects');
        expect(screen.queryByRole('navigation')).toBeNull();
    });

    it('renders nothing without a token', () => {
        localStorage.clear();
        renderAt('/projects');
        expect(screen.queryByRole('navigation')).toBeNull();
    });

    it.each(['/', '/login', '/register', '/post-register', '/access-denied'])(
        'renders nothing on %s', (path) => {
            renderAt(path);
            expect(screen.queryByRole('navigation')).toBeNull();
        }
    );
});
