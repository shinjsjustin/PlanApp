import React from 'react';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation, useNavigationType } from 'react-router-dom';
import ProtectedRoute from './ProtectedRoute';

const base64Url = (value) => btoa(JSON.stringify(value)).replace(/=+$/, '');

// Unsigned: jwt-decode only reads the payload.
const tokenExpiringAt = (exp) =>
    [base64Url({ alg: 'none', typ: 'JWT' }), base64Url({ access: 1, exp }), 'sig'].join('.');

const Arrival = () => {
    const { pathname, search } = useLocation();
    return <p>{`${useNavigationType()} ${pathname}${search}`}</p>;
};

afterEach(() => localStorage.clear());

it.each([
    ['missing', null],
    ['expired', tokenExpiringAt(1)],
    ['malformed', 'not-a-token'],
])('replaces a page visited with a %s token by login carrying the page', (_label, token) => {
    if (token) localStorage.setItem('token', token);

    render(
        <MemoryRouter initialEntries={['/projects/7?tab=thoughts#top']}>
            <Routes>
                <Route path="/projects/:id" element={<ProtectedRoute>secret</ProtectedRoute>} />
                <Route path="/login" element={<Arrival />} />
            </Routes>
        </MemoryRouter>
    );

    expect(
        screen.getByText('REPLACE /login?next=%2Fprojects%2F7%3Ftab%3Dthoughts%23top')
    ).not.toBeNull();
    expect(localStorage.getItem('token')).toBeNull();
});
