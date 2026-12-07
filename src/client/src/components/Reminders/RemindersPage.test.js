import React from 'react';
import { render, screen, within, waitFor, fireEvent, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import RemindersPage from './RemindersPage';
import useReminders from '../../hooks/useReminders';
import usePlaces from '../../hooks/usePlaces';
import useWaiting from '../../hooks/useWaiting';
import { ApiError } from '../../lib/api';
import { todayKey } from '../../lib/dates';

jest.mock('../../hooks/useReminders');
jest.mock('../../hooks/usePlaces');
jest.mock('../../hooks/useWaiting');
jest.mock('./PushButton', () => () => <p>push button</p>);
jest.mock('./SubcategoryManager', () => ({ placeId, onChanged }) => (
    <div>
        <p>{`subcategories of ${placeId}`}</p>
        <button type="button" onClick={onChanged}>Changed</button>
    </div>
));
jest.mock('./ReminderForm', () => ({ reminder, onSubmit, onCancel, onDelete, saveFailed }) => (
    <div>
        <p>{reminder ? `form for ${reminder.title}` : 'blank form'}</p>
        {saveFailed && <p>save failed</p>}
        <button type="button" onClick={() => onSubmit({ title: 'Saved' })}>Save</button>
        <button type="button" onClick={onCancel}>Cancel form</button>
        {onDelete && <button type="button" onClick={onDelete}>Delete</button>}
    </div>
));

const HOME = { id: 1, name: 'Home' };
const SHOP = { id: 2, name: 'Shop' };
const reminder = (id, title, status = 'open') => ({
    id, title, status, place: null, subcategory: null, person: null, project: null, todo: null,
    dueDate: null, dueTime: null, alertAt: null, trigger: 'none', priority: 'normal',
    snoozedUntil: null, repeat: { rule: 'none', every: null, weekdays: [] }, overdue: false,
});

let hook;
let waiting;

beforeEach(() => {
    hook = {
        status: 'ready', reminders: [reminder(1, 'Buy milk')], error: null,
        add: jest.fn().mockResolvedValue(true), edit: jest.fn().mockResolvedValue(true),
        remove: jest.fn().mockResolvedValue(true), done: jest.fn().mockResolvedValue(true),
        dismiss: jest.fn().mockResolvedValue(true), reopen: jest.fn().mockResolvedValue(true),
        snooze: jest.fn().mockResolvedValue(true), reload: jest.fn(),
    };
    waiting = {
        status: 'ready', timeZone: 'America/Los_Angeles', gates: [], cards: [], tray: { lines: [] }, error: null,
        done: jest.fn().mockResolvedValue(), reply: jest.fn().mockResolvedValue(), later: jest.fn().mockResolvedValue(),
        press: jest.fn().mockResolvedValue(),
        undo: jest.fn().mockResolvedValue(), send: jest.fn().mockResolvedValue(),
    };
    useWaiting.mockImplementation(() => waiting);
    useReminders.mockImplementation(() => hook);
    usePlaces.mockReturnValue({ status: 'ready', places: [HOME, SHOP], error: null });
});

afterEach(() => window.history.replaceState(null, '', '/'));

const openEdit = async () => {
    await userEvent.click(screen.getByRole('button', { name: 'Edit' }));
};

const lastQuery = () => useReminders.mock.calls[useReminders.mock.calls.length - 1][0];

describe('RemindersPage', () => {
    test('shows the heading, default query and the reminders', () => {
        render(<RemindersPage />);
        expect(screen.getByRole('heading', { name: 'Reminders' })).toBeInTheDocument();
        expect(screen.getByText('Buy milk')).toBeInTheDocument();
        expect(lastQuery()).toEqual({ placeId: undefined, status: 'open', sort: 'due' });
    });

    test('place filter offers All, each place and No place and queries by place', async () => {
        render(<RemindersPage />);
        const select = screen.getByLabelText('Place');
        expect(within(select).getAllByRole('option').map((o) => o.textContent)).toEqual(['All', 'Home', 'Shop', 'No place']);
        await userEvent.selectOptions(select, 'Shop');
        expect(lastQuery().placeId).toBe(2);
        await userEvent.selectOptions(select, 'No place');
        expect(lastQuery().placeId).toBe('none');
        await userEvent.selectOptions(select, 'All');
        expect(lastQuery().placeId).toBeUndefined();
    });

    test('view buttons map to open, snoozed and history', async () => {
        render(<RemindersPage />);
        await userEvent.click(screen.getByRole('button', { name: 'Snoozed' }));
        expect(lastQuery().status).toBe('snoozed');
        await userEvent.click(screen.getByRole('button', { name: 'History' }));
        expect(lastQuery().status).toBe('history');
        await userEvent.click(screen.getByRole('button', { name: 'Open' }));
        expect(lastQuery().status).toBe('open');
    });

    test('sort select offers the four sorts with due first', async () => {
        render(<RemindersPage />);
        const select = screen.getByLabelText('Sort');
        expect(within(select).getAllByRole('option').map((o) => o.value)).toEqual(['due', 'place', 'subcategory', 'created']);
        await userEvent.selectOptions(select, 'subcategory');
        expect(lastQuery().sort).toBe('subcategory');
    });

    test('New reminder saves through add and closes on success', async () => {
        render(<RemindersPage />);
        await userEvent.click(screen.getByRole('button', { name: '+ New' }));
        expect(screen.getByRole('dialog')).toBeInTheDocument();
        await userEvent.click(screen.getByRole('button', { name: 'Save' }));
        expect(hook.add).toHaveBeenCalledWith({ title: 'Saved' });
        await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    });

    test('a failed save keeps the dialog open and shows the hook error', async () => {
        hook.add.mockResolvedValue(false);
        hook.error = 'Title is too long';
        render(<RemindersPage />);
        await userEvent.click(screen.getByRole('button', { name: '+ New' }));
        await userEvent.click(screen.getByRole('button', { name: 'Save' }));
        expect(screen.getByRole('dialog')).toBeInTheDocument();
        expect(await within(screen.getByRole('dialog')).findByText('Title is too long')).toBeInTheDocument();
        expect(await screen.findByText('save failed')).toBeInTheDocument();
    });

    test('Edit opens the form with the reminder and saves through edit', async () => {
        render(<RemindersPage />);
        await openEdit();
        expect(screen.getByText('form for Buy milk')).toBeInTheDocument();
        await userEvent.click(screen.getByRole('button', { name: 'Save' }));
        expect(hook.edit).toHaveBeenCalledWith(1, { title: 'Saved' });
        await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    });

    test('Delete in the edit dialog removes only after confirming and closes the dialog', async () => {
        const confirm = jest.spyOn(window, 'confirm').mockReturnValue(false);
        render(<RemindersPage />);
        expect(screen.queryByRole('button', { name: 'Delete' })).not.toBeInTheDocument();
        await openEdit();
        await userEvent.click(screen.getByRole('button', { name: 'Delete' }));
        expect(confirm).toHaveBeenCalledWith('Delete this reminder?');
        expect(hook.remove).not.toHaveBeenCalled();
        expect(screen.getByRole('dialog')).toBeInTheDocument();
        confirm.mockReturnValue(true);
        await userEvent.click(screen.getByRole('button', { name: 'Delete' }));
        expect(hook.remove).toHaveBeenCalledWith(1);
        await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
        confirm.mockRestore();
    });

    test('the new reminder form offers no Delete', async () => {
        render(<RemindersPage />);
        await userEvent.click(screen.getByRole('button', { name: '+ New' }));
        expect(screen.queryByRole('button', { name: 'Delete' })).not.toBeInTheDocument();
    });

    test('shows the waiting error on the page', () => {
        waiting.error = 'Waiting is down';
        render(<RemindersPage />);
        expect(screen.getByRole('alert')).toHaveTextContent('Waiting is down');
    });

    test('a failed action shows the hook error on the page', () => {
        hook.error = 'Reminder is not open';
        render(<RemindersPage />);
        expect(screen.getByRole('alert')).toHaveTextContent('Reminder is not open');
    });

    test('loading, empty and load error states show text', () => {
        hook.status = 'loading';
        const { rerender } = render(<RemindersPage />);
        expect(screen.getByText('Loading reminders...')).toBeInTheDocument();
        hook.status = 'ready';
        hook.reminders = [];
        rerender(<RemindersPage />);
        expect(screen.getAllByText('Nothing here')).toHaveLength(4);
        hook.status = 'error';
        hook.error = 'Could not load';
        rerender(<RemindersPage />);
        expect(screen.getByRole('alert')).toHaveTextContent('Could not load');
        expect(screen.queryByText('Nothing here')).not.toBeInTheDocument();
    });

    test('shows the subcategory manager only when one place is filtered', async () => {
        render(<RemindersPage />);
        const select = screen.getByLabelText('Place');
        expect(screen.queryByText(/subcategories of/)).not.toBeInTheDocument();
        await userEvent.selectOptions(select, 'Shop');
        expect(screen.getByText('subcategories of 2')).toBeInTheDocument();
        await userEvent.selectOptions(select, 'No place');
        expect(screen.queryByText(/subcategories of/)).not.toBeInTheDocument();
        await userEvent.selectOptions(select, 'Home');
        expect(screen.getByText('subcategories of 1')).toBeInTheDocument();
        await userEvent.selectOptions(select, 'All');
        expect(screen.queryByText(/subcategories of/)).not.toBeInTheDocument();
    });

    test('reloads reminders when the manager reports a change', async () => {
        render(<RemindersPage />);
        await userEvent.selectOptions(screen.getByLabelText('Place'), 'Shop');
        expect(hook.reload).not.toHaveBeenCalled();
        await userEvent.click(screen.getByRole('button', { name: 'Changed' }));
        expect(hook.reload).toHaveBeenCalledTimes(1);
    });

    test('renders the notifications button in the header', () => {
        render(<RemindersPage />);
        expect(within(screen.getByRole('banner')).getByText('push button')).toBeInTheDocument();
    });

    describe('?open=<id>', () => {
        test('opens that reminder edit dialog and clears the param', async () => {
            hook.reminders = [reminder(1, 'Buy milk'), reminder(7, 'Call mum')];
            window.history.pushState(null, '', '/reminders?open=7&x=1');
            render(<RemindersPage />);
            expect(await screen.findByText('form for Call mum')).toBeInTheDocument();
            expect(window.location.search).toBe('?x=1');
        });

        test('waits for the list to load before opening', () => {
            hook.status = 'loading';
            hook.reminders = [];
            window.history.pushState(null, '', '/reminders?open=1');
            const { rerender } = render(<RemindersPage />);
            expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
            expect(window.location.search).toBe('?open=1');
            hook.status = 'ready';
            hook.reminders = [reminder(1, 'Buy milk')];
            rerender(<RemindersPage />);
            expect(screen.getByText('form for Buy milk')).toBeInTheDocument();
        });

        test('does nothing for an id that is not in the list', () => {
            window.history.pushState(null, '', '/reminders?open=99');
            render(<RemindersPage />);
            expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
        });

        test('opens only once, so a closed dialog stays closed', async () => {
            window.history.pushState(null, '', '/reminders?open=1');
            render(<RemindersPage />);
            await userEvent.click(await screen.findByRole('button', { name: 'Cancel form' }));
            await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
        });
    });

    test('desktop header keeps push button, Shortcuts setup and no More menu', () => {
        render(<RemindersPage />);
        expect(screen.queryByRole('button', { name: 'More' })).not.toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Back to Open' })).not.toBeInTheDocument();
    });

    test('header links to the Shortcuts setup page', () => {
        render(<RemindersPage />);
        const link = within(screen.getByRole('banner')).getByRole('link', { name: 'Shortcuts setup' });
        expect(link).toHaveAttribute('href', '/shortcuts');
    });

    describe('?place=<id>', () => {
        test('starts with that place selected and clears the param', () => {
            window.history.pushState(null, '', '/reminders?place=2&x=1');
            render(<RemindersPage />);
            expect(screen.getByLabelText('Place')).toHaveValue('2');
            expect(lastQuery().placeId).toBe(2);
            expect(window.location.search).toBe('?x=1');
        });

        test('ignores a non-numeric value and stays on all places', () => {
            window.history.pushState(null, '', '/reminders?place=abc');
            render(<RemindersPage />);
            expect(screen.getByLabelText('Place')).toHaveValue('');
            expect(lastQuery().placeId).toBeUndefined();
        });
    });

    describe('lanes', () => {
        const dated = (id, title, dueDate) => ({ ...reminder(id, title), dueDate });
        const headings = () => screen.queryAllByRole('heading', { level: 2 }).map((h) => h.textContent);
        const gate = { id: 'g1', title: 'Plan the trip', area: 'Travel', outcome: null, closesAt: '2999-01-01T05:00:00.000Z' };
        const card = (id, title, weight, createdAt = '2000-01-01T00:00:00.000Z') => ({ id, title, body: `Do ${title}`, weight, createdAt });
        const stubNarrow = (isNarrow) => {
            window.matchMedia = jest.fn().mockReturnValue({
                matches: isNarrow, addEventListener: jest.fn(), removeEventListener: jest.fn(),
            });
        };
        const lane = (label) => screen.getByRole('heading', { name: new RegExp(`^${label}`) }).closest('section');

        beforeEach(() => {
            hook.reminders = [
                dated(1, 'Late', '2000-01-01'), dated(4, 'Later still', '1999-01-01'),
                dated(2, 'Far', '2999-01-01'), reminder(3, 'Someday'),
            ];
        });

        afterEach(() => {
            delete window.matchMedia;
        });

        test('Open shows four lane headings with counts, empty ones say Nothing here', () => {
            render(<RemindersPage />);
            expect(headings()).toEqual(['Overdue (2)', 'Today (0)', 'Upcoming (1)', 'No date (1)']);
            expect(within(lane('Today')).getByText('Nothing here')).toBeInTheDocument();
            expect(within(lane('Overdue')).getByText('Late')).toBeInTheDocument();
            expect(within(lane('Overdue')).getByText('Later still')).toBeInTheDocument();
            expect(within(lane('Upcoming')).getByText('Far')).toBeInTheDocument();
        });

        test('lanes stay under every Sort and keep the hook order inside a lane', async () => {
            render(<RemindersPage />);
            await userEvent.selectOptions(screen.getByLabelText('Sort'), 'place');
            expect(headings()).toEqual(['Overdue (2)', 'Today (0)', 'Upcoming (1)', 'No date (1)']);
            const text = lane('Overdue').textContent;
            expect(text.indexOf('Late')).toBeLessThan(text.indexOf('Later still'));
        });

        test('Snoozed and History show a flat card list with no lanes', async () => {
            render(<RemindersPage />);
            await userEvent.click(screen.getByRole('button', { name: 'History' }));
            expect(headings()).toEqual([]);
            expect(document.querySelectorAll('article.reminder-card')).toHaveLength(4);
            await userEvent.click(screen.getByRole('button', { name: 'Snoozed' }));
            expect(headings()).toEqual([]);
            expect(screen.queryByText('Nothing here')).not.toBeInTheDocument();
        });

        test('an empty Snoozed view says No reminders here.', async () => {
            hook.reminders = [];
            render(<RemindersPage />);
            await userEvent.click(screen.getByRole('button', { name: 'Snoozed' }));
            expect(screen.getByText('No reminders here.')).toBeInTheDocument();
        });

        test('Open lists GATES and WAITING ON YOU above the lanes', () => {
            waiting.gates = [gate];
            waiting.cards = [card('b', 'Beta', 'urgent'), card('a', 'Alpha', 'whenever')];
            render(<RemindersPage />);
            expect(headings()).toEqual(['GATES', 'WAITING ON YOU', 'Overdue (2)', 'Today (0)', 'Upcoming (1)', 'No date (1)']);
            const text = document.body.textContent;
            expect(text.indexOf('Plan the trip')).toBeLessThan(text.indexOf('Beta'));
            expect(text.indexOf('Beta')).toBeLessThan(text.indexOf('Alpha'));
            expect(text.indexOf('Alpha')).toBeLessThan(text.indexOf('Overdue (2)'));
            expect(screen.getByText('Urgent')).toBeInTheDocument();
            expect(screen.getByText('Do Beta')).toBeInTheDocument();
            expect(screen.getByText('Travel')).toBeInTheDocument();
        });

        test('a held gate shows Held and no countdown, an open one shows its close time', () => {
            waiting.gates = [{ ...gate, outcome: 'held' }, { ...gate, id: 'g2', title: 'Other' }];
            render(<RemindersPage />);
            expect(screen.getAllByText('Held')).toHaveLength(1);
            expect(screen.getAllByText(/^Closes /)).toHaveLength(1);
        });

        test('Snoozed and History show no gates or cards', async () => {
            waiting.gates = [gate];
            waiting.cards = [card('a', 'Alpha', 'week')];
            render(<RemindersPage />);
            await userEvent.click(screen.getByRole('button', { name: 'Snoozed' }));
            expect(screen.queryByText('Plan the trip')).not.toBeInTheDocument();
            expect(screen.queryByText('Alpha')).not.toBeInTheDocument();
            await userEvent.click(screen.getByRole('button', { name: 'History' }));
            expect(screen.queryByText('Plan the trip')).not.toBeInTheDocument();
        });

        test('Waiting cards show without any reminders', () => {
            hook.reminders = [];
            waiting.cards = [card('a', 'Alpha', 'week')];
            render(<RemindersPage />);
            expect(screen.getByText('Alpha')).toBeInTheDocument();
        });

        test('desktop shows 8 of 10 Waiting cards, Show 2 more expands and Show fewer collapses', async () => {
            waiting.gates = [gate, { ...gate, id: 'g2', title: 'Second gate' }];
            waiting.cards = Array.from({ length: 10 }, (_, i) => card(`c${i}`, `Card ${i}`, 'week'));
            render(<RemindersPage />);
            expect(screen.getAllByText(/^Card \d$/)).toHaveLength(8);
            expect(screen.getByText('Second gate')).toBeInTheDocument();
            await userEvent.click(screen.getByRole('button', { name: 'Show 2 more' }));
            expect(screen.getAllByText(/^Card \d$/)).toHaveLength(10);
            expect(screen.queryByRole('button', { name: /Show .* more/ })).not.toBeInTheDocument();
            await userEvent.click(screen.getByRole('button', { name: 'Show fewer' }));
            expect(screen.getAllByText(/^Card \d$/)).toHaveLength(8);
            expect(screen.getByRole('button', { name: 'Show 2 more' })).toBeInTheDocument();
        });

        test('8 Waiting cards or fewer on desktop show no toggle', () => {
            waiting.cards = Array.from({ length: 8 }, (_, i) => card(`c${i}`, `Card ${i}`, 'week'));
            render(<RemindersPage />);
            expect(screen.queryByRole('button', { name: /Show/ })).not.toBeInTheDocument();
        });

        describe('under 700px', () => {
            beforeEach(() => stubNarrow(true));

            test('shows only the first lane, Overdue when it has cards, and no other lane', () => {
                render(<RemindersPage />);
                expect(headings()).toEqual(['Overdue (2)']);
                expect(screen.getByText('Late')).toBeInTheDocument();
                expect(screen.queryByText('Far')).not.toBeInTheDocument();
                expect(screen.getByRole('button', { name: 'Overdue (2)' })).toHaveAttribute('aria-pressed', 'true');
            });

            test('opens on Today when nothing is overdue and the switch picks a lane', async () => {
                hook.reminders = [dated(2, 'Far', '2999-01-01'), dated(5, 'Now', todayKey())];
                render(<RemindersPage />);
                expect(screen.getByText('Now')).toBeInTheDocument();
                expect(screen.queryByText('Far')).not.toBeInTheDocument();
                await userEvent.click(screen.getByRole('button', { name: 'Upcoming (1)' }));
                expect(screen.getByText('Far')).toBeInTheDocument();
                expect(screen.queryByText('Now')).not.toBeInTheDocument();
                expect(screen.getByRole('button', { name: 'Upcoming (1)' })).toHaveAttribute('aria-pressed', 'true');
                expect(screen.getByRole('button', { name: 'Today (1)' })).toHaveAttribute('aria-pressed', 'false');
            });

            test('tapping Today shows the Today cards', async () => {
                hook.reminders = [dated(5, 'Now', todayKey()), dated(1, 'Late', '2000-01-01')];
                render(<RemindersPage />);
                await userEvent.click(screen.getByRole('button', { name: 'Today (1)' }));
                expect(screen.getByText('Now')).toBeInTheDocument();
                expect(screen.queryByText('Late')).not.toBeInTheDocument();
            });

            test('shows all gates, the 3 newest Waiting cards and a See all button', async () => {
                waiting.gates = [gate, { ...gate, id: 'g2', title: 'Second gate' }];
                waiting.cards = [
                    card('a', 'Oldest', 'week', '2000-01-01T00:00:00.000Z'),
                    card('b', 'Newest', 'week', '2000-01-04T00:00:00.000Z'),
                    card('c', 'Middle', 'week', '2000-01-03T00:00:00.000Z'),
                    card('d', 'Older', 'week', '2000-01-02T00:00:00.000Z'),
                ];
                render(<RemindersPage />);
                expect(screen.getByText('Plan the trip')).toBeInTheDocument();
                expect(screen.getByText('Second gate')).toBeInTheDocument();
                expect(screen.getByText('Newest')).toBeInTheDocument();
                expect(screen.getByText('Middle')).toBeInTheDocument();
                expect(screen.getByText('Older')).toBeInTheDocument();
                expect(screen.queryByText('Oldest')).not.toBeInTheDocument();
                await userEvent.click(screen.getByRole('button', { name: 'See all' }));
                expect(screen.getByText('Oldest')).toBeInTheDocument();
                expect(screen.queryByRole('button', { name: 'See all' })).not.toBeInTheDocument();
                await userEvent.click(screen.getByRole('button', { name: 'Show fewer' }));
                expect(screen.queryByText('Oldest')).not.toBeInTheDocument();
                expect(screen.getByRole('button', { name: 'See all' })).toBeInTheDocument();
            });

            test('three Waiting cards or fewer show no See all button', () => {
                waiting.cards = [card('a', 'Alpha', 'week'), card('b', 'Beta', 'week'), card('c', 'Gamma', 'week')];
                render(<RemindersPage />);
                expect(screen.queryByRole('button', { name: 'See all' })).not.toBeInTheDocument();
            });

            test('the header has Reminders, More and + New and no Filters, push or Shortcuts setup', () => {
                render(<RemindersPage />);
                const header = within(screen.getByRole('banner'));
                expect(header.getByRole('heading', { name: 'Reminders' })).toBeInTheDocument();
                expect(header.getByRole('button', { name: 'More' })).toBeInTheDocument();
                expect(header.getByRole('button', { name: '+ New' })).toBeInTheDocument();
                expect(screen.queryByRole('button', { name: 'Filters' })).not.toBeInTheDocument();
                expect(screen.queryByText('push button')).not.toBeInTheDocument();
                expect(screen.queryByRole('link', { name: 'Shortcuts setup' })).not.toBeInTheDocument();
                expect(screen.queryByLabelText('Place')).not.toBeInTheDocument();
            });

            test('Place, views and Sort sit behind the More menu', async () => {
                render(<RemindersPage />);
                await userEvent.click(screen.getByRole('button', { name: 'More' }));
                expect(screen.getByLabelText('Place')).toBeInTheDocument();
                expect(screen.getByLabelText('Sort')).toBeInTheDocument();
                await userEvent.selectOptions(screen.getByLabelText('Sort'), 'created');
                expect(lastQuery().sort).toBe('created');
                expect(screen.queryByLabelText('Sort')).not.toBeInTheDocument();
                await userEvent.click(screen.getByRole('button', { name: 'More' }));
                await userEvent.click(screen.getByRole('button', { name: 'History' }));
                expect(lastQuery().status).toBe('history');
            });

            test('Snoozed shows a flat list with no lane switch and Back to Open returns to Open', async () => {
                render(<RemindersPage />);
                expect(screen.queryByRole('button', { name: 'Back to Open' })).not.toBeInTheDocument();
                await userEvent.click(screen.getByRole('button', { name: 'More' }));
                await userEvent.click(screen.getByRole('button', { name: 'Snoozed' }));
                expect(document.querySelectorAll('article.reminder-card')).toHaveLength(4);
                expect(screen.queryByRole('button', { name: 'Overdue (2)' })).not.toBeInTheDocument();
                await userEvent.click(screen.getByRole('button', { name: 'Back to Open' }));
                expect(lastQuery().status).toBe('open');
                expect(screen.queryByRole('button', { name: 'Back to Open' })).not.toBeInTheDocument();
            });

            test('History also offers Back to Open', async () => {
                render(<RemindersPage />);
                await userEvent.click(screen.getByRole('button', { name: 'More' }));
                await userEvent.click(screen.getByRole('button', { name: 'History' }));
                expect(screen.getByRole('button', { name: 'Back to Open' })).toBeInTheDocument();
            });
        });
    });

    describe('tags bar', () => {
        const HOME_TAG = { id: 10, name: 'Home' };
        const WORK_TAG = { id: 11, name: 'Work' };
        const tagged = (id, title, tags, dueDate = null) => ({ ...reminder(id, title), tags, dueDate });
        const bar = () => screen.getByRole('group', { name: 'Tags' });
        const stubNarrow = () => {
            window.matchMedia = jest.fn().mockReturnValue({
                matches: true, addEventListener: jest.fn(), removeEventListener: jest.fn(),
            });
        };

        beforeEach(() => {
            hook.addTag = jest.fn().mockResolvedValue(true);
            hook.removeTag = jest.fn().mockResolvedValue(true);
            hook.reminders = [
                tagged(1, 'Mow lawn', [HOME_TAG], '2000-01-01'),
                tagged(2, 'Send invoice', [WORK_TAG], '2999-01-01'),
                tagged(3, 'Fix sink', [HOME_TAG, WORK_TAG]),
                tagged(4, 'Plain', []),
            ];
        });

        afterEach(() => {
            delete window.matchMedia;
        });

        test('lists each tag in use as an unpressed button', () => {
            render(<RemindersPage />);
            const buttons = within(bar()).getAllByRole('button');
            expect(buttons.map((b) => b.textContent)).toEqual(['All (4)', 'Home (2)', 'Work (2)', 'No tag (1)']);
            expect(buttons[0]).toHaveAttribute('aria-pressed', 'true');
            buttons.slice(1).forEach((b) => expect(b).toHaveAttribute('aria-pressed', 'false'));
        });

        test('No tag filters to untagged reminders and says Showing N of M with no tag', async () => {
            render(<RemindersPage />);
            await userEvent.click(within(bar()).getByRole('button', { name: 'No tag (1)' }));
            expect(within(bar()).getByRole('button', { name: 'No tag (1)' })).toHaveAttribute('aria-pressed', 'true');
            expect(within(bar()).getByRole('button', { name: 'All (4)' })).toHaveAttribute('aria-pressed', 'false');
            expect(screen.getByText('Plain')).toBeInTheDocument();
            expect(screen.queryByText('Mow lawn')).not.toBeInTheDocument();
            expect(screen.getByText('Showing 1 of 4 with no tag')).toBeInTheDocument();
        });

        test('All clears a chosen tag', async () => {
            render(<RemindersPage />);
            await userEvent.click(within(bar()).getByRole('button', { name: 'Work (2)' }));
            await userEvent.click(within(bar()).getByRole('button', { name: 'All (4)' }));
            expect(screen.getByText('Plain')).toBeInTheDocument();
            expect(within(bar()).getByRole('button', { name: 'All (4)' })).toHaveAttribute('aria-pressed', 'true');
        });

        test('shows no bar when no reminder has tags', () => {
            hook.reminders = [tagged(4, 'Plain', [])];
            render(<RemindersPage />);
            expect(screen.queryByRole('group', { name: 'Tags' })).not.toBeInTheDocument();
        });

        test('shows no bar in Snoozed and History', async () => {
            render(<RemindersPage />);
            await userEvent.click(screen.getByRole('button', { name: 'Snoozed' }));
            expect(screen.queryByRole('group', { name: 'Tags' })).not.toBeInTheDocument();
            await userEvent.click(screen.getByRole('button', { name: 'History' }));
            expect(screen.queryByRole('group', { name: 'Tags' })).not.toBeInTheDocument();
            expect(document.querySelectorAll('article.reminder-card')).toHaveLength(4);
        });

        test('tapping a tag filters lanes and counts and says Showing N of M', async () => {
            render(<RemindersPage />);
            await userEvent.click(within(bar()).getByRole('button', { name: /^Home \(\d+\)$/ }));
            expect(within(bar()).getByRole('button', { name: /^Home \(\d+\)$/ })).toHaveAttribute('aria-pressed', 'true');
            const headings = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);
            expect(headings).toEqual(['Overdue (1)', 'Today (0)', 'Upcoming (0)', 'No date (1)']);
            expect(screen.getByText('Mow lawn')).toBeInTheDocument();
            expect(screen.getByText('Fix sink')).toBeInTheDocument();
            expect(screen.queryByText('Send invoice')).not.toBeInTheDocument();
            expect(screen.queryByText('Plain')).not.toBeInTheDocument();
            expect(screen.getAllByText('Nothing here')).toHaveLength(2);
            expect(screen.getByText('Showing 2 of 4 tagged Home')).toBeInTheDocument();
        });

        test('Clear filter shows every reminder again', async () => {
            render(<RemindersPage />);
            await userEvent.click(within(bar()).getByRole('button', { name: /^Work \(\d+\)$/ }));
            await userEvent.click(screen.getByRole('button', { name: 'Clear filter' }));
            expect(screen.getByText('Plain')).toBeInTheDocument();
            expect(screen.queryByText(/^Showing/)).not.toBeInTheDocument();
            expect(screen.queryByRole('button', { name: 'Clear filter' })).not.toBeInTheDocument();
        });

        test('tapping the pressed tag again clears the filter', async () => {
            render(<RemindersPage />);
            await userEvent.click(within(bar()).getByRole('button', { name: /^Work \(\d+\)$/ }));
            await userEvent.click(within(bar()).getByRole('button', { name: /^Work \(\d+\)$/ }));
            expect(screen.getByText('Plain')).toBeInTheDocument();
            expect(within(bar()).getByRole('button', { name: /^Work \(\d+\)$/ })).toHaveAttribute('aria-pressed', 'false');
        });

        test('a chosen tag that drops out of the list clears the filter', async () => {
            const { rerender } = render(<RemindersPage />);
            await userEvent.click(within(bar()).getByRole('button', { name: /^Work \(\d+\)$/ }));
            hook.reminders = [tagged(1, 'Mow lawn', [HOME_TAG]), tagged(4, 'Plain', [])];
            rerender(<RemindersPage />);
            expect(screen.getByText('Plain')).toBeInTheDocument();
            expect(screen.queryByText(/^Showing/)).not.toBeInTheDocument();
        });

        test('cards offer the tags in use in their + Tag picker', async () => {
            render(<RemindersPage />);
            const card = screen.getByText('Plain').closest('article');
            await userEvent.click(within(card).getByRole('button', { name: '+ Tag' }));
            await userEvent.type(within(card).getByLabelText('Tag name'), 'wo');
            await userEvent.click(within(card).getByRole('button', { name: 'Work' }));
            expect(hook.addTag).toHaveBeenCalledWith(4, 'Work');
        });

        describe('under 700px', () => {
            beforeEach(stubNarrow);

            test('the bar shows without opening the menu', () => {
                render(<RemindersPage />);
                expect(screen.queryByLabelText('Place')).not.toBeInTheDocument();
                expect(bar()).toBeInTheDocument();
            });

            test('the lane switch counts follow the filter', async () => {
                render(<RemindersPage />);
                await userEvent.click(within(bar()).getByRole('button', { name: /^Work \(\d+\)$/ }));
                expect(screen.getByRole('button', { name: 'Upcoming (1)' })).toBeInTheDocument();
                expect(screen.getByRole('button', { name: 'Overdue (0)' })).toBeInTheDocument();
                expect(screen.getByRole('button', { name: 'No date (1)' })).toBeInTheDocument();
            });
        });
    });

    describe('item panel', () => {
        const card = { id: 'c1', title: 'Pick venue', body: 'Choose one', area: 'Events', link: 'https://x.test/a', weight: 'week', createdAt: '2000-01-01T00:00:00.000Z' };
        const renderCard = () => {
            hook.reminders = [];
            waiting.cards = [card];
            render(<RemindersPage />);
        };

        test('a Waiting card shows its actions inline and opens no side panel', async () => {
            renderCard();
            expect(screen.getByRole('link', { name: 'Open' })).toHaveAttribute('href', 'https://x.test/a');
            for (const name of ['Done', 'Reply', 'Later']) {
                expect(screen.getByRole('button', { name })).toBeInTheDocument();
            }
            await userEvent.click(screen.getByText('Pick venue'));
            expect(screen.queryByRole('complementary')).not.toBeInTheDocument();
        });

        test('Done calls done for the card', async () => {
            renderCard();
            await userEvent.click(screen.getByRole('button', { name: 'Done' }));
            expect(waiting.done).toHaveBeenCalledWith('c1');
        });

        test('Reply sends the typed text with Add to tray', async () => {
            renderCard();
            await userEvent.click(screen.getByRole('button', { name: 'Reply' }));
            await userEvent.type(screen.getByLabelText('Your reply'), 'Hall B');
            await userEvent.click(screen.getByRole('button', { name: 'Add to tray' }));
            expect(waiting.reply).toHaveBeenCalledWith('c1', 'Hall B');
        });

        test('Later on a card calls later with the next-day time', async () => {
            renderCard();
            await userEvent.click(screen.getByRole('button', { name: 'Later' }));
            await userEvent.click(screen.getByRole('button', { name: 'Tomorrow' }));
            expect(waiting.later).toHaveBeenCalledTimes(1);
            const [id, until] = waiting.later.mock.calls[0];
            expect(id).toBe('c1');
            expect(new Date(until).getHours()).toBe(9);
            expect(new Date(until) > new Date()).toBe(true);
        });

        test('Pick a date sends nine in the morning on that date', async () => {
            renderCard();
            await userEvent.click(screen.getByRole('button', { name: 'Later' }));
            await userEvent.click(screen.getByRole('button', { name: 'Pick a date' }));
            fireEvent.change(screen.getByLabelText('Date'), { target: { value: '2999-03-04' } });
            expect(waiting.later).toHaveBeenCalledWith('c1', new Date(2999, 2, 4, 9).toISOString());
        });

        test('a failed card action shows its message on the card', async () => {
            waiting.done.mockRejectedValue(new Error('Card is not open'));
            renderCard();
            await userEvent.click(screen.getByRole('button', { name: 'Done' }));
            expect(await screen.findByRole('alert')).toHaveTextContent('Card is not open');
        });


        test('a reminder card Done calls done for it', async () => {
            render(<RemindersPage />);
            await userEvent.click(screen.getByRole('button', { name: 'Done' }));
            expect(hook.done).toHaveBeenCalledWith(1);
        });

        test('a reminder Later calls snooze with the chosen time', async () => {
            render(<RemindersPage />);
            await userEvent.click(screen.getByRole('button', { name: 'Later' }));
            await userEvent.click(screen.getByRole('button', { name: 'Next week' }));
            expect(hook.snooze).toHaveBeenCalledTimes(1);
            const [id, until] = hook.snooze.mock.calls[0];
            expect(id).toBe(1);
            expect(new Date(until).getDay()).toBe(1);
        });

        test('Dismiss asks first; No keeps it, Yes dismisses', async () => {
            render(<RemindersPage />);
            await userEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
            expect(screen.getByText('Are you sure?')).toBeInTheDocument();
            expect(hook.dismiss).not.toHaveBeenCalled();
            await userEvent.click(screen.getByRole('button', { name: 'No' }));
            expect(hook.dismiss).not.toHaveBeenCalled();
            await userEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
            await userEvent.click(screen.getByRole('button', { name: 'Yes' }));
            expect(hook.dismiss).toHaveBeenCalledWith(1);
        });

        test('tapping the card body opens the edit dialog', async () => {
            render(<RemindersPage />);
            await userEvent.click(screen.getByRole('button', { name: /Buy milk/ }));
            expect(screen.getByText('form for Buy milk')).toBeInTheDocument();
        });

        test('a closed reminder offers Reopen and a confirmed Delete', async () => {
            hook.reminders = [reminder(1, 'Buy milk', 'done')];
            render(<RemindersPage />);
            await userEvent.click(screen.getByRole('button', { name: 'History' }));
            expect(screen.queryByRole('button', { name: 'Done' })).not.toBeInTheDocument();
            await userEvent.click(screen.getByRole('button', { name: 'Reopen' }));
            expect(hook.reopen).toHaveBeenCalledWith(1);
            await userEvent.click(screen.getByRole('button', { name: 'Delete' }));
            expect(hook.remove).not.toHaveBeenCalled();
            await userEvent.click(screen.getByRole('button', { name: 'Yes' }));
            expect(hook.remove).toHaveBeenCalledWith(1);
        });
    });

    describe('gate panel', () => {
        const gate = {
            id: 'g1', title: 'Plan the trip', area: 'Travel', outcome: null, ahead: 'Book flights',
            ifNothing: 'Keep the dates', closesAt: '2999-01-01T17:00:00.000Z',
        };
        const openGate = async () => {
            waiting.gates = [gate];
            render(<RemindersPage />);
            await userEvent.click(screen.getByRole('button', { name: /Plan the trip/ }));
            return screen.getByRole('complementary');
        };

        test('tapping a gate shows what goes ahead, the default and the time', async () => {
            const panel = await openGate();
            expect(within(panel).getByText('What goes ahead')).toBeInTheDocument();
            expect(within(panel).getByText('Book flights')).toBeInTheDocument();
            expect(within(panel).getByText('If you do nothing')).toBeInTheDocument();
            expect(within(panel).getByText('Keep the dates')).toBeInTheDocument();
            expect(within(panel).getByText('It goes ahead at 9:00 AM.')).toBeInTheDocument();
        });

        test('Green presses at once and closes the panel', async () => {
            await openGate();
            await userEvent.click(screen.getByRole('button', { name: 'Green' }));
            expect(waiting.press).toHaveBeenCalledWith('g1', 'green', undefined);
            await waitFor(() => expect(screen.queryByRole('complementary')).not.toBeInTheDocument());
        });

        test('Hold presses at once and keeps the panel open', async () => {
            await openGate();
            await userEvent.click(screen.getByRole('button', { name: 'Hold' }));
            expect(waiting.press).toHaveBeenCalledWith('g1', 'hold', undefined);
            expect(screen.getByRole('complementary')).toBeInTheDocument();
        });

        test('Reject asks Why? and sends the reason, only when not blank', async () => {
            await openGate();
            await userEvent.click(screen.getByRole('button', { name: 'Reject' }));
            expect(waiting.press).not.toHaveBeenCalled();
            const send = screen.getByRole('button', { name: 'Reject' });
            expect(send).toBeDisabled();
            await userEvent.type(screen.getByLabelText('Why?'), '  Too dear ');
            await userEvent.click(send);
            expect(waiting.press).toHaveBeenCalledWith('g1', 'reject', 'Too dear');
            await waitFor(() => expect(screen.queryByRole('complementary')).not.toBeInTheDocument());
        });

        test('a 409 shows the closed message and reloads the list', async () => {
            const onFocus = jest.fn();
            window.addEventListener('focus', onFocus);
            waiting.press.mockRejectedValue(new ApiError('gate_closed', 409));
            await openGate();
            await userEvent.click(screen.getByRole('button', { name: 'Green' }));
            expect(await screen.findByText('This gate has closed.')).toBeInTheDocument();
            expect(onFocus).toHaveBeenCalled();
            expect(screen.getByRole('complementary')).toBeInTheDocument();
            window.removeEventListener('focus', onFocus);
        });

        test('another failure shows its message', async () => {
            waiting.press.mockRejectedValue(new ApiError('Reason is too long', 400));
            await openGate();
            await userEvent.click(screen.getByRole('button', { name: 'Hold' }));
            expect(await screen.findByText('Reason is too long')).toBeInTheDocument();
        });
    });

    describe('tray bar', () => {
        const NOW_PLUS_24 = () => new Date(Date.now() + 24 * 60 * 1000 - 1000).toISOString();
        const lines = [
            { id: 'l1', kind: 'done', title: 'Pick venue', replyText: null },
            { id: 'l2', kind: 'reply', title: 'Book band', replyText: 'Friday works' },
        ];
        const fillTray = () => {
            waiting.tray = { lines, autoSendAt: NOW_PLUS_24(), lastBatch: null };
        };

        test('closed bar counts the lines and the auto-send time', () => {
            fillTray();
            render(<RemindersPage />);
            expect(screen.getByText('2 ready for Bourne \u00B7 sends on its own in 24 min')).toBeInTheDocument();
            expect(screen.queryByRole('button', { name: 'Send to Bourne' })).not.toBeInTheDocument();
        });

        test('opening lists each line with its reply, Undo calls undo with the line id', async () => {
            fillTray();
            render(<RemindersPage />);
            await userEvent.click(screen.getByRole('button', { name: 'Open tray' }));
            expect(screen.getByText('Done: Pick venue')).toBeInTheDocument();
            expect(screen.getByText('Reply on Book band: Friday works')).toBeInTheDocument();
            expect(screen.getByText('Friday works')).toBeInTheDocument();
            await userEvent.click(screen.getAllByRole('button', { name: 'Undo' })[1]);
            expect(waiting.undo).toHaveBeenCalledWith('l2');
        });

        test('Send to Bourne calls send', async () => {
            fillTray();
            render(<RemindersPage />);
            await userEvent.click(screen.getByRole('button', { name: 'Open tray' }));
            await userEvent.click(screen.getByRole('button', { name: 'Send to Bourne' }));
            expect(waiting.send).toHaveBeenCalledWith();
        });

        test('a failed send shows its message', async () => {
            fillTray();
            waiting.send.mockRejectedValue(new Error('Bourne is away'));
            render(<RemindersPage />);
            await userEvent.click(screen.getByRole('button', { name: 'Open tray' }));
            await userEvent.click(screen.getByRole('button', { name: 'Send to Bourne' }));
            expect(await screen.findByText('Bourne is away')).toBeInTheDocument();
        });

        test('a failed undo shows its message', async () => {
            fillTray();
            waiting.undo.mockRejectedValue(new Error('Line is gone'));
            render(<RemindersPage />);
            await userEvent.click(screen.getByRole('button', { name: 'Open tray' }));
            await userEvent.click(screen.getAllByRole('button', { name: 'Undo' })[0]);
            expect(await screen.findByText('Line is gone')).toBeInTheDocument();
        });

        test('with no lines a last batch shows only the sent label', () => {
            waiting.tray = { lines: [], autoSendAt: null, lastBatch: { sentAt: '2000-01-01T00:00:00.000Z', receivedAt: '2000-01-01T00:01:00.000Z' } };
            render(<RemindersPage />);
            expect(screen.getByText('Bourne got it')).toBeInTheDocument();
            expect(screen.queryByRole('button', { name: 'Open tray' })).not.toBeInTheDocument();
        });

        test('with no lines and no batch nothing shows', () => {
            waiting.tray = { lines: [], autoSendAt: null, lastBatch: null };
            render(<RemindersPage />);
            expect(screen.queryByRole('button', { name: 'Open tray' })).not.toBeInTheDocument();
            expect(screen.queryByText(/ready for Bourne/)).not.toBeInTheDocument();
        });
    });

    describe('card sheet', () => {
        const stub = (matches) => {
            window.matchMedia = jest.fn().mockReturnValue({
                matches, addEventListener: jest.fn(), removeEventListener: jest.fn(),
            });
        };
        beforeEach(() => {
            hook.reminders = [{ ...reminder(1, 'Buy milk'), dueDate: todayKey() }];
        });
        afterEach(() => {
            delete window.matchMedia;
        });

        test('on phone tapping a card body opens the sheet named after the reminder', async () => {
            stub(true);
            render(<RemindersPage />);
            await userEvent.click(screen.getByText('Buy milk'));
            expect(screen.getByLabelText('Buy milk')).toBeInTheDocument();
            expect(screen.queryByText('form for Buy milk')).not.toBeInTheDocument();
        });

        test('Edit in the sheet closes it and opens the form', async () => {
            stub(true);
            render(<RemindersPage />);
            await userEvent.click(screen.getByText('Buy milk'));
            await userEvent.click(within(screen.getByLabelText('Buy milk')).getByRole('button', { name: 'Edit' }));
            expect(screen.getByText('form for Buy milk')).toBeInTheDocument();
            expect(screen.queryByLabelText('Buy milk')).not.toBeInTheDocument();
        });

        test('Done in the sheet calls the page action and closes it', async () => {
            stub(true);
            render(<RemindersPage />);
            await userEvent.click(screen.getByText('Buy milk'));
            await userEvent.click(within(screen.getByLabelText('Buy milk')).getByRole('button', { name: 'Done' }));
            expect(hook.done).toHaveBeenCalledWith(1);
            await waitFor(() => expect(screen.queryByLabelText('Buy milk')).not.toBeInTheDocument());
        });

        describe('toast', () => {
            afterEach(() => jest.useRealTimers());

            test('on phone Done from a card shows Marked done and it goes away after the timeout', async () => {
                jest.useFakeTimers();
                stub(true);
                render(<RemindersPage />);
                fireEvent.click(screen.getByRole('button', { name: 'Done' }));
                await act(async () => {});
                expect(screen.getByRole('status')).toHaveTextContent('Marked done');
                act(() => jest.advanceTimersByTime(3300));
                expect(screen.queryByRole('status')).not.toBeInTheDocument();
            });

            test('on phone Done from the sheet shows Marked done', async () => {
                stub(true);
                render(<RemindersPage />);
                await userEvent.click(screen.getByText('Buy milk'));
                await userEvent.click(within(screen.getByLabelText('Buy milk')).getByRole('button', { name: 'Done' }));
                expect(await screen.findByRole('status')).toHaveTextContent('Marked done');
            });

            test('on phone Dismiss shows Dismissed', async () => {
                stub(true);
                render(<RemindersPage />);
                await userEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
                await userEvent.click(screen.getByRole('button', { name: 'Yes' }));
                expect(await screen.findByRole('status')).toHaveTextContent('Dismissed');
            });

            test('a failed action on phone shows no toast', async () => {
                stub(true);
                hook.done.mockResolvedValue(false);
                render(<RemindersPage />);
                await userEvent.click(screen.getByRole('button', { name: 'Done' }));
                expect(hook.done).toHaveBeenCalledWith(1);
                expect(screen.queryByRole('status')).not.toBeInTheDocument();
            });

            test('on desktop no toast appears', async () => {
                render(<RemindersPage />);
                await userEvent.click(screen.getByRole('button', { name: 'Done' }));
                expect(hook.done).toHaveBeenCalledWith(1);
                expect(screen.queryByRole('status')).not.toBeInTheDocument();
            });
        });

        test('on desktop tapping a card body opens the edit form', async () => {
            render(<RemindersPage />);
            await userEvent.click(screen.getByText('Buy milk'));
            expect(screen.getByText('form for Buy milk')).toBeInTheDocument();
        });
    });
});
