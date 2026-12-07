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

test('an open card lists its buttons Done, Dismiss, Later, Edit', () => {
    setup();
    const names = screen.getAllByRole('button').map((button) => button.textContent);
    const actionNames = names.filter((name) => ['Done', 'Dismiss', 'Later', 'Edit'].includes(name));
    expect(actionNames).toEqual(['Done', 'Dismiss', 'Later', 'Edit']);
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

describe('tags', () => {
    const tagged = { ...open, tags: [{ id: 1, name: 'Errands' }] };
    const ALL = [{ id: 1, name: 'Errands' }, { id: 2, name: 'Work' }];
    const setupTags = (addTag = jest.fn().mockResolvedValue(true)) => {
        const actions = { done: jest.fn(), addTag, removeTag: jest.fn() };
        render(<ReminderCard reminder={tagged} now={NOW} actions={actions} onEdit={jest.fn()} allTags={ALL} />);
        return actions;
    };

    test('x on a pill calls removeTag with the reminder and tag ids', () => {
        const actions = setupTags();
        click('Remove tag Errands');
        expect(actions.removeTag).toHaveBeenCalledWith(41, 1);
    });

    test('+ Tag offers tags not on the card and picking adds by name, then closes', async () => {
        const actions = setupTags();
        click('+ Tag');
        expect(screen.queryByRole('button', { name: 'Errands' })).toBeNull();
        fireEvent.change(screen.getByLabelText('Tag name'), { target: { value: 'wor' } });
        click('Work');
        expect(actions.addTag).toHaveBeenCalledWith(41, 'Work');
        await screen.findByRole('button', { name: '+ Tag' });
        expect(screen.queryByLabelText('Tag name')).toBeNull();
    });

    test('Create tag adds the trimmed name; picker stays open when add fails', async () => {
        const actions = setupTags(jest.fn().mockResolvedValue(false));
        click('+ Tag');
        fireEvent.change(screen.getByLabelText('Tag name'), { target: { value: ' Garden ' } });
        click('Create tag');
        expect(actions.addTag).toHaveBeenCalledWith(41, 'Garden');
        await Promise.resolve();
        expect(screen.getByLabelText('Tag name')).toBeTruthy();
    });

    test('Cancel closes the picker; pills never open Edit', () => {
        const actions = setupTags();
        click('+ Tag');
        click('Cancel');
        expect(screen.queryByLabelText('Tag name')).toBeNull();
        expect(actions.addTag).not.toHaveBeenCalled();
    });
});

test('with onOpen the body tap calls onOpen, not onEdit', () => {
    const actions = { done: jest.fn() };
    const onEdit = jest.fn();
    const onOpen = jest.fn();
    render(<ReminderCard reminder={open} now={NOW} actions={actions} onEdit={onEdit} onOpen={onOpen} />);
    fireEvent.click(screen.getByText('Drop off paperwork'));
    expect(onOpen).toHaveBeenCalledWith(open);
    expect(onEdit).not.toHaveBeenCalled();
    click('Edit');
    expect(onEdit).toHaveBeenCalledWith(open);
});
