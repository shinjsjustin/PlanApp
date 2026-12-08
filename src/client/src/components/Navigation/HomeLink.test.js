import React from 'react';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import HomeLink from './HomeLink';
import useIsPhone from '../../hooks/useIsPhone';

jest.mock('../../hooks/useIsPhone');

const renderAt = (path) =>
    render(
        <MemoryRouter initialEntries={[path]}>
            <HomeLink />
        </MemoryRouter>
    );

beforeEach(() => {
    useIsPhone.mockReturnValue(false);
    localStorage.setItem('token', 't');
});
afterEach(() => localStorage.clear());

describe('HomeLink', () => {
    it.each(['/reminders', '/calendar', '/chores', '/shortcuts'])(
        'links Home to /projects on desktop %s', (path) => {
            renderAt(path);
            expect(screen.getByRole('link', { name: 'Home' })).toHaveAttribute('href', '/projects');
        }
    );

    it('shows on a project page on desktop', () => {
        renderAt('/projects/7');
        expect(screen.getByRole('link', { name: 'Home' })).toHaveAttribute('href', '/projects');
    });

    it.each(['/projects', '/', '/login', '/register', '/post-register', '/access-denied'])(
        'shows nothing on %s', (path) => {
            renderAt(path);
            expect(screen.queryByRole('link', { name: 'Home' })).toBeNull();
        }
    );

    it('shows nothing without a token', () => {
        localStorage.clear();
        renderAt('/reminders');
        expect(screen.queryByRole('link', { name: 'Home' })).toBeNull();
    });

    describe('on phone', () => {
        beforeEach(() => useIsPhone.mockReturnValue(true));

        it.each(['/reminders', '/calendar', '/chores', '/thoughts', '/address-book', '/projects/7'])(
            'shows nothing on %s', (path) => {
                renderAt(path);
                expect(screen.queryByRole('link', { name: 'Home' })).toBeNull();
            }
        );

        it('shows on a non-tab page like /shortcuts', () => {
            renderAt('/shortcuts');
            expect(screen.getByRole('link', { name: 'Home' })).toHaveAttribute('href', '/projects');
        });
    });
});
