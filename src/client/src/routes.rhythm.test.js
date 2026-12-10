import { render, screen } from '@testing-library/react';
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom';
import routes from './routes';

test('/rhythm replace-redirects to /track', () => {
    const Where = () => <div>{useLocation().pathname}</div>;
    render(
        <MemoryRouter initialEntries={['/rhythm']}>
            <Routes>
                <Route path="/rhythm" element={routes.find((r) => r.path === '/rhythm').element} />
                <Route path="/track" element={<Where />} />
            </Routes>
        </MemoryRouter>
    );
    expect(screen.getByText('/track')).toBeInTheDocument();
});
