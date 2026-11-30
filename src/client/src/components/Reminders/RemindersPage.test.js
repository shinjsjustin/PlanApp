import React from 'react';
import { render, screen, within, waitFor, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import RemindersPage from './RemindersPage';
import useReminders from '../../hooks/useReminders';
import usePlaces from '../../hooks/usePlaces';
import useWaiting from '../../hooks/useWaiting';
import { ApiError } from '../../lib/api';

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
    await userEvent.click(screen.getByRole('button', { name: /Buy milk/ }));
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
        expect(screen.getByText('No reminders here.')).toBeInTheDocument();
        hook.status = 'error';
        hook.error = 'Could not load';
        rerender(<RemindersPage />);
        expect(screen.getByRole('alert')).toHaveTextContent('Could not load');
        expect(screen.queryByText('No reminders here.')).not.toBeInTheDocument();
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

    describe('date groups', () => {
        const dated = (id, title, dueDate) => ({ ...reminder(id, title), dueDate });
        const headings = () => screen.queryAllByRole('heading', { level: 2 }).map((h) => h.textContent);
        const gate = { id: 'g1', title: 'Plan the trip', area: 'Travel', outcome: null, closesAt: '2999-01-01T05:00:00.000Z' };
        const card = (id, title, weight) => ({ id, title, body: `Do ${title}`, weight, createdAt: '2000-01-01T00:00:00.000Z' });

        beforeEach(() => {
            hook.reminders = [dated(1, 'Late', '2000-01-01'), dated(2, 'Far', '2999-01-01'), reminder(3, 'Someday')];
        });

        test('Open sorted by Due groups under headings for the groups present', () => {
            render(<RemindersPage />);
            expect(headings()).toEqual(['Overdue', 'Upcoming', 'No date']);
            expect(document.querySelectorAll('ul.reminder-list')).toHaveLength(3);
        });

        test('Place sort shows a flat list with no headings', async () => {
            render(<RemindersPage />);
            await userEvent.selectOptions(screen.getByLabelText('Sort'), 'place');
            expect(headings()).toEqual([]);
            expect(document.querySelectorAll('ul.reminder-list')).toHaveLength(1);
        });

        test('Snoozed and History views show no headings', async () => {
            render(<RemindersPage />);
            await userEvent.click(screen.getByRole('button', { name: 'History' }));
            expect(headings()).toEqual([]);
            await userEvent.click(screen.getByRole('button', { name: 'Snoozed' }));
            expect(headings()).toEqual([]);
        });

        test('Open lists GATES, then WAITING ON YOU in API order, then the date groups', () => {
            waiting.gates = [gate];
            waiting.cards = [card('b', 'Beta', 'urgent'), card('a', 'Alpha', 'whenever')];
            render(<RemindersPage />);
            expect(headings()).toEqual(['GATES', 'WAITING ON YOU', 'Overdue', 'Upcoming', 'No date']);
            const text = document.body.textContent;
            expect(text.indexOf('Plan the trip')).toBeLessThan(text.indexOf('Beta'));
            expect(text.indexOf('Beta')).toBeLessThan(text.indexOf('Alpha'));
            expect(text.indexOf('Alpha')).toBeLessThan(text.indexOf('Late'));
            expect(screen.getByText('Urgent')).toBeInTheDocument();
            expect(screen.getByText('Whenever')).toBeInTheDocument();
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

        test('gates and cards stand in for the empty message', () => {
            hook.reminders = [];
            waiting.cards = [card('a', 'Alpha', 'week')];
            render(<RemindersPage />);
            expect(screen.getByText('Alpha')).toBeInTheDocument();
            expect(screen.queryByText('No reminders here.')).not.toBeInTheDocument();
        });
    });

    describe('item panel', () => {
        const card = { id: 'c1', title: 'Pick venue', body: 'Choose one', area: 'Events', link: 'https://x.test/a', weight: 'week', createdAt: '2000-01-01T00:00:00.000Z' };
        const openCard = async () => {
            waiting.cards = [card];
            render(<RemindersPage />);
            await userEvent.click(screen.getByRole('button', { name: /Pick venue/ }));
            return screen.getByRole('complementary');
        };

        test('tapping a card opens its panel with details, link and the three actions', async () => {
            const panel = await openCard();
            expect(within(panel).getByText('Area: Events')).toBeInTheDocument();
            expect(within(panel).getByText(/^Since /)).toBeInTheDocument();
            expect(within(panel).getByRole('link')).toHaveAttribute('href', 'https://x.test/a');
            for (const name of ['Done', 'Reply', 'Later', 'Close']) {
                expect(within(panel).getByRole('button', { name })).toBeInTheDocument();
            }
        });

        test('Escape and Close shut the panel', async () => {
            await openCard();
            await userEvent.keyboard('{Escape}');
            expect(screen.queryByRole('complementary')).not.toBeInTheDocument();
            await userEvent.click(screen.getByRole('button', { name: /Pick venue/ }));
            await userEvent.click(screen.getByRole('button', { name: 'Close' }));
            expect(screen.queryByRole('complementary')).not.toBeInTheDocument();
        });

        test('Done calls done for the card and closes the panel', async () => {
            await openCard();
            await userEvent.click(screen.getByRole('button', { name: 'Done' }));
            expect(waiting.done).toHaveBeenCalledWith('c1');
            await waitFor(() => expect(screen.queryByRole('complementary')).not.toBeInTheDocument());
        });

        test('Reply sends the typed text with Add to tray', async () => {
            await openCard();
            await userEvent.click(screen.getByRole('button', { name: 'Reply' }));
            expect(screen.getByRole('button', { name: 'Add to tray' })).toBeDisabled();
            await userEvent.type(screen.getByLabelText('Your reply'), 'Hall B');
            await userEvent.click(screen.getByRole('button', { name: 'Add to tray' }));
            expect(waiting.reply).toHaveBeenCalledWith('c1', 'Hall B');
            await waitFor(() => expect(screen.queryByRole('complementary')).not.toBeInTheDocument());
        });

        test('with the Reply box open, Later still works', async () => {
            await openCard();
            await userEvent.click(screen.getByRole('button', { name: 'Reply' }));
            await userEvent.click(screen.getByRole('button', { name: 'Later' }));
            await userEvent.click(screen.getByRole('button', { name: 'Tomorrow' }));
            expect(waiting.later).toHaveBeenCalledTimes(1);
        });

        test('with the Reply box open, Done still closes the card', async () => {
            await openCard();
            await userEvent.click(screen.getByRole('button', { name: 'Reply' }));
            await userEvent.click(screen.getByRole('button', { name: 'Done' }));
            expect(waiting.done).toHaveBeenCalledWith('c1');
        });

        test('Later on a card calls later with the next-day time', async () => {
            await openCard();
            await userEvent.click(screen.getByRole('button', { name: 'Later' }));
            await userEvent.click(screen.getByRole('button', { name: 'Tomorrow' }));
            expect(waiting.later).toHaveBeenCalledTimes(1);
            const [id, until] = waiting.later.mock.calls[0];
            expect(id).toBe('c1');
            expect(new Date(until).getHours()).toBe(9);
            expect(new Date(until) > new Date()).toBe(true);
        });

        test('Pick a date sends nine in the morning on that date', async () => {
            await openCard();
            await userEvent.click(screen.getByRole('button', { name: 'Later' }));
            await userEvent.click(screen.getByRole('button', { name: 'Pick a date' }));
            fireEvent.change(screen.getByLabelText('Date'), { target: { value: '2999-03-04' } });
            expect(waiting.later).toHaveBeenCalledWith('c1', new Date(2999, 2, 4, 9).toISOString());
        });

        test('a failed card action shows its message and keeps the panel open', async () => {
            waiting.done.mockRejectedValue(new Error('Card is not open'));
            const panel = await openCard();
            await userEvent.click(screen.getByRole('button', { name: 'Done' }));
            expect(await within(panel).findByRole('alert')).toHaveTextContent('Card is not open');
            expect(screen.getByRole('complementary')).toBeInTheDocument();
        });

        test('a reminder panel Done calls done and closes', async () => {
            render(<RemindersPage />);
            await userEvent.click(screen.getByRole('button', { name: /Buy milk/ }));
            await userEvent.click(screen.getByRole('button', { name: 'Done' }));
            expect(hook.done).toHaveBeenCalledWith(1);
            await waitFor(() => expect(screen.queryByRole('complementary')).not.toBeInTheDocument());
        });

        test('a reminder Later calls snooze with the chosen time', async () => {
            render(<RemindersPage />);
            await userEvent.click(screen.getByRole('button', { name: /Buy milk/ }));
            await userEvent.click(screen.getByRole('button', { name: 'Later' }));
            await userEvent.click(screen.getByRole('button', { name: 'Next week' }));
            expect(hook.snooze).toHaveBeenCalledTimes(1);
            const [id, until] = hook.snooze.mock.calls[0];
            expect(id).toBe(1);
            expect(new Date(until).getDay()).toBe(1);
        });

        test('Dismiss asks first; No keeps it, Yes dismisses', async () => {
            render(<RemindersPage />);
            await userEvent.click(screen.getByRole('button', { name: /Buy milk/ }));
            await userEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
            expect(screen.getByText('Are you sure?')).toBeInTheDocument();
            expect(hook.dismiss).not.toHaveBeenCalled();
            await userEvent.click(screen.getByRole('button', { name: 'No' }));
            expect(hook.dismiss).not.toHaveBeenCalled();
            await userEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
            await userEvent.click(screen.getByRole('button', { name: 'Yes' }));
            expect(hook.dismiss).toHaveBeenCalledWith(1);
        });

        test('while Are you sure? shows, Edit still opens the edit dialog', async () => {
            render(<RemindersPage />);
            await userEvent.click(screen.getByRole('button', { name: /Buy milk/ }));
            await userEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
            expect(screen.getByText('Are you sure?')).toBeInTheDocument();
            await userEvent.click(screen.getByRole('button', { name: 'Edit' }));
            expect(screen.getByRole('dialog')).toBeInTheDocument();
            expect(hook.dismiss).not.toHaveBeenCalled();
        });

        test('a closed reminder offers Reopen and a confirmed Delete', async () => {
            hook.reminders = [reminder(1, 'Buy milk', 'done')];
            render(<RemindersPage />);
            await userEvent.click(screen.getByRole('button', { name: /Buy milk/ }));
            expect(screen.queryByRole('button', { name: 'Done' })).not.toBeInTheDocument();
            await userEvent.click(screen.getByRole('button', { name: 'Reopen' }));
            expect(hook.reopen).toHaveBeenCalledWith(1);
            await waitFor(() => expect(screen.queryByRole('complementary')).not.toBeInTheDocument());
            await userEvent.click(screen.getByRole('button', { name: /Buy milk/ }));
            await userEvent.click(screen.getByRole('button', { name: 'Delete' }));
            expect(hook.remove).not.toHaveBeenCalled();
            await userEvent.click(screen.getByRole('button', { name: 'Yes' }));
            expect(hook.remove).toHaveBeenCalledWith(1);
        });

        test('a failed reminder action shows the hook error in the panel', async () => {
            hook.done.mockResolvedValue(false);
            hook.error = 'Reminder is not open';
            render(<RemindersPage />);
            await userEvent.click(screen.getByRole('button', { name: /Buy milk/ }));
            await userEvent.click(screen.getByRole('button', { name: 'Done' }));
            expect(await within(screen.getByRole('complementary')).findByRole('alert')).toHaveTextContent('Reminder is not open');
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
});
