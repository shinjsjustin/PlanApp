import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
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

    // The cards have buttons of the same names, so these look inside the pop-up.
    const inDialog = () => within(screen.getByRole('dialog'));
    const click = (name) => fireEvent.click(inDialog().getByRole('button', { name }));
    const type = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
    const bodyLoads = () => api.get.mock.calls.filter(([path]) => path === '/body').length;

    const openHistory = async () => {
        const page = routeFor('/body').element.props.children;
        render(<MemoryRouter>{page}</MemoryRouter>);
        fireEvent.click(await screen.findByRole('button', { name: 'History' }));
        await inDialog().findByRole('button', { name: 'Edit' });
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

describe('/body cards', () => {
    const AREAS = [
        { area: 'chest', name: 'Chest', level: 0, daysSince: null, lastDoneOn: null },
        { area: 'biceps', name: 'Biceps', level: 0, daysSince: null, lastDoneOn: null },
        { area: 'triceps', name: 'Triceps', level: 0, daysSince: null, lastDoneOn: null },
    ];
    const PRESS = {
        id: 4, name: 'Press', measure: 'reps', main: ['chest'], secondary: ['triceps'], archivedAt: null,
        daysSince: null, last: null,
    };
    const CURL = { ...PRESS, id: 7, name: 'Curl', main: ['biceps'], secondary: [], archivedAt: '2026-10-01' };

    const click = (name) => fireEvent.click(screen.getByRole('button', { name }));
    const type = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
    const gone = () => waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    const openPage = async ({ cards = [PRESS], archived = [] } = {}) => {
        api.get.mockImplementation(async (path) => (
            path === '/body' ? { today: '2026-10-29', areas: AREAS, cards, archived } : { entries: [] }
        ));
        render(<MemoryRouter>{routeFor('/body').element.props.children}</MemoryRouter>);
        await screen.findByRole('button', { name: 'New card' });
    };

    beforeEach(() => {
        api.get.mockReset();
        api.post.mockReset().mockResolvedValue({});
        api.patch.mockReset().mockResolvedValue({});
        window.confirm = jest.fn(() => true);
    });

    test('adds a card from the header when there are none yet', async () => {
        await openPage({ cards: [] });
        click('New card');
        type('Name', '  Dips ');
        type('Measure', 'seconds');
        type('Triceps', 'main');
        type('Chest', 'secondary');
        click('Save');
        await gone();
        expect(api.post.mock.calls).toEqual([
            ['/body/cards', { name: 'Dips', measure: 'seconds', main: ['triceps'], secondary: ['chest'] }],
        ]);
    });

    test('marks each bad field with its own error and saves nothing', async () => {
        await openPage();
        click('New card');
        click('Save');
        expect(screen.getByLabelText('Name')).toHaveAttribute('aria-invalid', 'true');
        expect(screen.getByLabelText('Name')).toHaveAccessibleDescription('Enter a name.');
        expect(screen.getByLabelText('Name')).toHaveFocus();
        expect(screen.getByLabelText('Chest')).toHaveAttribute('aria-invalid', 'true');
        expect(screen.getByLabelText('Chest')).toHaveAccessibleDescription('Pick at least one main muscle.');
        expect(api.post).not.toHaveBeenCalled();
    });

    test('a refused name keeps the form open with the server message', async () => {
        api.post.mockRejectedValue(new Error('You already have a card with that name.'));
        await openPage();
        click('New card');
        type('Name', 'Press');
        type('Chest', 'main');
        click('Save');
        const dialog = screen.getByRole('dialog');
        expect(await within(dialog).findByText('You already have a card with that name.')).toBeInTheDocument();
        expect(screen.getByLabelText('Name')).toHaveValue('Press');
        expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled();
    });

    test('edits a card from its current fields, saving once however often Save is pressed', async () => {
        await openPage();
        click('Edit');
        expect(screen.getByLabelText('Name')).toHaveValue('Press');
        expect(screen.getByLabelText('Chest')).toHaveValue('main');
        expect(screen.getByLabelText('Triceps')).toHaveValue('secondary');
        expect(screen.getByLabelText('Biceps')).toHaveValue('');
        type('Triceps', '');
        click('Save');
        fireEvent.submit(screen.getByLabelText('Name').closest('form'));
        await gone();
        expect(api.patch.mock.calls).toEqual([
            ['/body/cards/4', { name: 'Press', measure: 'reps', main: ['chest'], secondary: [] }],
        ]);
    });

    test('a muscle set back to what it was is not an unsaved change', async () => {
        await openPage();
        click('Edit');
        type('Chest', '');
        type('Chest', 'main');
        click('Cancel');
        expect(window.confirm).not.toHaveBeenCalled();
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    test('archives only once confirmed, and only once', async () => {
        await openPage();
        click('Edit');
        window.confirm.mockReturnValueOnce(false);
        click('Archive');
        expect(api.post).not.toHaveBeenCalled();
        click('Archive');
        click('Archive');
        await gone();
        expect(api.post.mock.calls).toEqual([['/body/cards/4/archive']]);
        expect(window.confirm).toHaveBeenLastCalledWith('Archive this card? Its history is kept.');
    });

    test('a new card has nothing to archive', async () => {
        await openPage();
        click('New card');
        expect(screen.queryByRole('button', { name: 'Archive' })).not.toBeInTheDocument();
    });

    test('restores an archived card, listed even with no active card', async () => {
        await openPage({ cards: [], archived: [CURL] });
        expect(screen.getByText('Curl')).toBeInTheDocument();
        click('Restore');
        await waitFor(() => expect(api.get).toHaveBeenCalledTimes(2));
        expect(api.post.mock.calls).toEqual([['/body/cards/7/restore']]);
    });

    test('opens an archived card history without a new entry', async () => {
        await openPage({ cards: [], archived: [CURL] });
        click('History');
        expect(await screen.findByText('No entries yet.')).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Add entry' })).not.toBeInTheDocument();
        expect(api.get).toHaveBeenCalledWith('/body/cards/7/entries');
    });

    test('has no archived section when nothing is archived', async () => {
        await openPage();
        expect(screen.queryByRole('heading', { name: 'Archived' })).not.toBeInTheDocument();
    });
});
