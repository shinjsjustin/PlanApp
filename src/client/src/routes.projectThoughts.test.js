import { render, screen } from '@testing-library/react';
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom';
import routes from './routes';

describe('/projects/:id/thoughts route', () => {
    test('redirects to the project page Thoughts tab', () => {
        const entry = routes.find((route) => route.path === '/projects/:id/thoughts');
        const Where = () => <div>{useLocation().pathname + useLocation().search}</div>;
        render(
            <MemoryRouter initialEntries={['/projects/7/thoughts']}>
                <Routes>
                    <Route path="/projects/:id/thoughts" element={entry.element} />
                    <Route path="/projects/:id" element={<Where />} />
                </Routes>
            </MemoryRouter>
        );
        expect(screen.getByText('/projects/7?tab=thoughts')).toBeInTheDocument();
    });
});
