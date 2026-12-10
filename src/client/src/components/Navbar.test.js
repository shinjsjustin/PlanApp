import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import Navbar from './Navbar';

afterEach(() => localStorage.clear());

const renderNavbar = () => render(
    <MemoryRouter>
        <Navbar />
        <Routes>
            <Route path="/projects" element={<div>projects page</div>} />
            <Route path="/track" element={<div>track page</div>} />
            <Route path="/lived" element={<div>lived page</div>} />
            <Route path="*" element={null} />
        </Routes>
    </MemoryRouter>
);

describe('Navbar', () => {
    test('panel offers Projects and no Dashboard', async () => {
        localStorage.setItem('token', 'abc');
        renderNavbar();
        await userEvent.click(screen.getByTitle('Account'));
        expect(screen.getByRole('button', { name: 'Projects' })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Dashboard' })).toBeNull();
    });

    test.each([['Track', 'track page'], ['Lived', 'lived page']])(
        '%s button navigates to its page and Calendar is gone', async (name, text) => {
            localStorage.setItem('token', 'abc');
            renderNavbar();
            await userEvent.click(screen.getByTitle('Account'));
            expect(screen.queryByRole('button', { name: 'Calendar' })).toBeNull();
            await userEvent.click(screen.getByRole('button', { name }));
            expect(screen.getByText(text)).toBeInTheDocument();
        }
    );

    test('Projects button navigates to /projects', async () => {
        localStorage.setItem('token', 'abc');
        renderNavbar();
        await userEvent.click(screen.getByTitle('Account'));
        await userEvent.click(screen.getByRole('button', { name: 'Projects' }));
        expect(screen.getByText('projects page')).toBeInTheDocument();
    });
});
