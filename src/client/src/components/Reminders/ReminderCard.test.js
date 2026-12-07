import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import ReminderCard from './ReminderCard';

const NOW = new Date('2026-11-03T12:00:00.000Z');
const open = { id: 41, title: 'Drop off paperwork', status: 'open', priority: 'normal', overdue: false };

const setup = (reminder = open) => {
    const actions = { done: jest.fn(), snooze: jest.fn(), dismiss: jest.fn(), reopen: jest.fn(), remove: jest.fn() };
    const onEdit = jest.fn();
    render(<ReminderCard reminder={reminder} now={NOW} actions={actions} onEdit={onEdit} />);
    return { actions, onEdit };
};
const click = (name) => fireEvent.click(screen.getByRole('button', { name }));

test('Done calls actions.done with the id', () => {
    const { actions } = setup();
    click('Done');
    expect(actions.done).toHaveBeenCalledWith(41);
});

test('Later offers choices and the pick snoozes', () => {
    const { actions } = setup();
    expect(screen.queryByRole('button', { name: 'Tomorrow' })).toBeNull();
    click('Later');
    click('Next week');
    expect(actions.snooze).toHaveBeenCalledTimes(1);
    expect(actions.snooze.mock.calls[0][0]).toBe(41);
    expect(typeof actions.snooze.mock.calls[0][1]).toBe('string');
    expect(screen.getByRole('button', { name: 'Pick a date' })).toBeTruthy();
});

test('Dismiss needs Yes; No cancels', () => {
    const { actions } = setup();
    click('Dismiss');
    expect(screen.getByText('Are you sure?')).toBeTruthy();
    click('No');
    expect(actions.dismiss).not.toHaveBeenCalled();
    click('Dismiss');
    click('Yes');
    expect(actions.dismiss).toHaveBeenCalledWith(41);
});

test('card body and Edit call onEdit with the reminder', () => {
    const { onEdit } = setup();
    fireEvent.click(screen.getByText('Drop off paperwork'));
    click('Edit');
    expect(onEdit).toHaveBeenCalledTimes(2);
    expect(onEdit).toHaveBeenCalledWith(open);
});

test('shows High priority and Overdue badges', () => {
    setup({ ...open, priority: 'high', overdue: true });
    expect(screen.getByText('High priority')).toBeTruthy();
    expect(screen.getByText('Overdue')).toBeTruthy();
});

test('closed card shows Reopen and Delete needing Yes', () => {
    const { actions } = setup({ ...open, status: 'done' });
    expect(screen.queryByRole('button', { name: 'Done' })).toBeNull();
    click('Reopen');
    expect(actions.reopen).toHaveBeenCalledWith(41);
    click('Delete');
    expect(actions.remove).not.toHaveBeenCalled();
    click('Yes');
    expect(actions.remove).toHaveBeenCalledWith(41);
});
