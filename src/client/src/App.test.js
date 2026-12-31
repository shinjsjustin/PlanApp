import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import App from './App';
import { api } from './lib/api';

jest.mock('./hooks/useIsPhone', () => ({ __esModule: true, default: () => true }));
jest.mock('./lib/api', () => ({
    api: { get: jest.fn(), post: jest.fn(), patch: jest.fn(), delete: jest.fn() },
    ApiError: class ApiError extends Error {},
}));

const base64Url = (value) => btoa(JSON.stringify(value)).replace(/=+$/, '');
const ONE_HOUR_S = 3600;

// Unsigned: jwt-decode only reads the payload.
const unexpiredToken = () =>
    [
        base64Url({ alg: 'none', typ: 'JWT' }),
        base64Url({ access: 1, exp: Math.floor(Date.now() / 1000) + ONE_HOUR_S }),
        'sig',
    ].join('.');

beforeEach(() => {
    localStorage.setItem('token', unexpiredToken());
    api.get.mockResolvedValue([]);
});

afterEach(() => {
    localStorage.clear();
    jest.clearAllMocks();
});

it.each(['/', '/post-register'])('mounts no tab bar at %s', (path) => {
    window.history.pushState({}, '', path);
    render(<App />);
    expect(screen.queryByRole('navigation', { name: 'Tabs' })).toBeNull();
});

it('mounts the tab bar at /projects with a token', async () => {
    window.history.pushState({}, '', '/projects');
    render(<App />);
    expect(await screen.findByRole('navigation', { name: 'Tabs' })).not.toBeNull();
    expect(screen.getByRole('link', { name: 'Home' })).not.toBeNull();
    // Let ProjectsHome's mocked load settle inside act.
    await act(async () => {});
});

describe('logging in', () => {
    beforeEach(() => {
        localStorage.clear();
        global.fetch = jest.fn();
    });

    afterEach(() => {
        delete global.fetch;
    });

    const submitLogin = (status, body) => {
        global.fetch.mockResolvedValue({ status, json: async () => body });
        render(<App />);
        fireEvent.change(screen.getByPlaceholderText('Email'), {
            target: { value: 'a@b.test' },
        });
        fireEvent.change(screen.getByPlaceholderText('Password'), {
            target: { value: 'pw' },
        });
        fireEvent.click(screen.getByRole('button', { name: 'Log In' }));
    };

    it('replaces login with the page named by next after a 200', async () => {
        window.history.pushState({}, '', '/login?next=%2Funrouted%3Fa%3D1%23b');
        const entries = window.history.length;

        submitLogin(200, { token: unexpiredToken() });

        await act(async () => {});
        const { pathname, search, hash } = window.location;
        expect(`${pathname}${search}${hash}`).toBe('/unrouted?a=1#b');
        expect(window.history.length).toBe(entries);
        expect(JSON.parse(global.fetch.mock.calls[0][1].body)).toEqual({
            email: 'a@b.test',
            password: 'pw',
        });
    });

    it.each([400, 401, 403, 429])('shows the server error for a %s', async (status) => {
        window.history.pushState({}, '', '/login');

        submitLogin(status, { error: `Refused with ${status}` });

        expect(await screen.findByText(`Refused with ${status}`)).not.toBeNull();
    });
});
