import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Navigate, Routes, Route, useLocation } from 'react-router-dom';
import ProtectedRoute from './config/ProtectedRoute';
import routes from './routes';
import RemindersPage from './components/Reminders/RemindersPage';
import BodyPage from './components/Body/BodyPage';
import EntryHistory from './components/Body/EntryHistory';
import { api } from './lib/api';

jest.mock('./lib/api');

const routeFor = (path) => routes.find((route) => route.path === path);

describe('routes', () => {
    test('mounts the project page at /projects/:id', () => {
        expect(routeFor('/projects/:id')).toBeDefined();
    });

    test('keeps both project routes behind ProtectedRoute', () => {
        // A project page reachable without a token would render someone's plan
        // to an anonymous visitor before the API ever refused them.
        ['/projects', '/projects/:id'].forEach((path) => {
            expect(routeFor(path).element.type).toBe(ProtectedRoute);
        });
    });

    test('keeps /track and /lived behind ProtectedRoute', () => {
        // Both show the private plan, so they are no more public than projects.
        ['/track', '/lived'].forEach((path) => {
            expect(routeFor(path).element.type).toBe(ProtectedRoute);
        });
    });

    test('/calendar redirects to /track keeping the query string', () => {
        const Search = () => <div>{useLocation().pathname + useLocation().search}</div>;
        render(
            <MemoryRouter initialEntries={['/calendar?google=complete&code=c']}>
                <Routes>
                    <Route path="/calendar" element={routeFor('/calendar').element} />
                    <Route path="/track" element={<Search />} />
                </Routes>
            </MemoryRouter>
        );
        expect(screen.getByText('/track?google=complete&code=c')).toBeInTheDocument();
    });

    test('redirects /register to /login', () => {
        const { element } = routeFor('/register');
        expect(element.type).toBe(Navigate);
        expect(element.props.to).toBe('/login');
    });

    test('mounts the thoughts page at /thoughts behind ProtectedRoute', () => {
        expect(routeFor('/thoughts')).toBeDefined();
        expect(routeFor('/thoughts').element.type).toBe(ProtectedRoute);
    });

    test('/waiting renders the Waiting page behind ProtectedRoute', () => {
        expect(routeFor('/waiting').element.type).toBe(ProtectedRoute);
        expect(routeFor('/waiting').element.props.children.type).toBe(RemindersPage);
    });

    test('/body renders the Body page behind ProtectedRoute', () => {
        expect(routeFor('/body').element.type).toBe(ProtectedRoute);
        expect(routeFor('/body').element.props.children.type).toBe(BodyPage);
    });

    test('/reminders redirects to /waiting keeping the query string', () => {
        const Search = () => <div>{useLocation().pathname + useLocation().search}</div>;
        render(
            <MemoryRouter initialEntries={['/reminders?card=7']}>
                <Routes>
                    <Route path="/reminders" element={routeFor('/reminders').element} />
                    <Route path="/waiting" element={<Search />} />
                </Routes>
            </MemoryRouter>
        );
        expect(screen.getByText('/waiting?card=7')).toBeInTheDocument();
    });

    test('/dashboard redirects to /projects', () => {
        const dashboard = routeFor('/dashboard');
        render(
            <MemoryRouter initialEntries={['/dashboard']}>
                <Routes>
                    <Route path="/dashboard" element={dashboard.element} />
                    <Route path="/projects" element={<div>projects page</div>} />
                </Routes>
            </MemoryRouter>
        );
        expect(screen.getByText('projects page')).toBeInTheDocument();
    });
});

describe('/body history pop-up', () => {
    const CARD = {
        id: 4, name: 'Row', measure: 'reps', main: ['upper-back'], secondary: [], archivedAt: null,
        daysSince: 2, last: { sets: 3, amount: 10, pounds: 25, doneOn: '2026-10-27' },
    };
    const ENTRY = {
        id: 90, cardId: 4, doneOn: '2026-10-27', sets: 3, amount: 40, measure: 'feet', pounds: null,
    };
    const BODY = { today: '2026-10-29', areas: [], cards: [CARD], archived: [] };

    const click = (name) => fireEvent.click(screen.getByRole('button', { name }));
    const type = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
    const bodyLoads = () => api.get.mock.calls.filter(([path]) => path === '/body').length;

    const openHistory = async () => {
        const page = routeFor('/body').element.props.children;
        render(<MemoryRouter>{page}</MemoryRouter>);
        fireEvent.click(await screen.findByRole('button', { name: 'History' }));
        await screen.findByRole('button', { name: 'Edit' });
    };

    beforeEach(() => {
        api.get.mockImplementation(async (path) => (path === '/body' ? BODY : { entries: [ENTRY] }));
        api.post.mockResolvedValue({});
        api.patch.mockResolvedValue({});
        api.delete.mockResolvedValue({});
        window.confirm = jest.fn(() => true);
    });

    test('adds an entry dated today, reloads the body and closes the form', async () => {
        await openHistory();
        click('Add entry');
        click('Save');
        await waitFor(() => expect(screen.queryByRole('button', { name: 'Save' })).not.toBeInTheDocument());
        expect(api.post.mock.calls).toEqual([
            ['/body/cards/4/entries', { sets: 3, amount: 10, pounds: 25, on: '2026-10-29' }],
        ]);
        expect(bodyLoads()).toBe(2);
    });

    test('edits an entry in its own measure and reloads the body', async () => {
        await openHistory();
        click('Edit');
        type('Feet', '50');
        type('Date', '2026-10-01');
        click('Save');
        await waitFor(() => expect(bodyLoads()).toBe(2));
        expect(api.patch.mock.calls).toEqual([
            ['/body/cards/4/entries/90', { sets: 3, amount: 50, pounds: null, on: '2026-10-01' }],
        ]);
    });

    test('deletes only once confirmed, then reloads the body', async () => {
        await openHistory();
        window.confirm.mockReturnValueOnce(false);
        click('Delete');
        expect(api.delete).not.toHaveBeenCalled();
        click('Delete');
        await waitFor(() => expect(bodyLoads()).toBe(2));
        expect(api.delete.mock.calls).toEqual([['/body/cards/4/entries/90']]);
    });

    test('a refused save keeps the form and its error, without reloading the body', async () => {
        api.post.mockRejectedValue(new Error('refused'));
        await openHistory();
        click('Add entry');
        click('Save');
        expect(await screen.findByText('refused')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled();
        expect(bodyLoads()).toBe(1);
    });

    test('asks before dropping a dirty form, and not once it has closed', async () => {
        await openHistory();
        click('Edit');
        type('Sets', '5');
        window.confirm.mockReturnValueOnce(false);
        click('Add entry');
        expect(screen.getByLabelText('Sets')).toHaveValue('5');
        click('Cancel');
        expect(window.confirm).toHaveBeenCalledTimes(2);
        fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
        expect(window.confirm).toHaveBeenCalledTimes(2);
    });

    test('offers no new entry on an archived card', async () => {
        render(
            <EntryHistory
                card={{ ...CARD, archivedAt: '2026-10-28' }}
                today="2026-10-29"
                onChanged={() => {}}
                onDirtyChange={() => {}}
            />
        );
        await screen.findByRole('button', { name: 'Edit' });
        expect(screen.queryByRole('button', { name: 'Add entry' })).not.toBeInTheDocument();
    });
});
