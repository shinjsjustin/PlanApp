import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import ReminderSheet from './ReminderSheet';

const NOW = new Date('2026-11-03T12:00:00.000Z');
const reminder = { id: 41, title: 'Drop off paperwork', status: 'open', tags: [{ id: 1, name: 'Home' }] };
const allTags = [{ id: 1, name: 'Home' }, { id: 2, name: 'Errands' }];

const setup = (result = true) => {
    const actions = {
        done: jest.fn().mockResolvedValue(result),
        dismiss: jest.fn().mockResolvedValue(result),
        snooze: jest.fn().mockResolvedValue(result),
        addTag: jest.fn().mockResolvedValue(result),
    };
    const onClose = jest.fn();
    const onEdit = jest.fn();
    render(<ReminderSheet reminder={reminder} now={NOW} actions={actions} allTags={allTags} onEdit={onEdit} onClose={onClose} />);
    return { actions, onClose, onEdit };
};
const click = (name) => fireEvent.click(screen.getByRole('button', { name }));

test('is named after the reminder', () => {
    setup();
    expect(screen.getByLabelText('Drop off paperwork')).toBeTruthy();
});

test('Done calls done with the id and closes on success', async () => {
    const { actions, onClose } = setup();
    click('Done');
    expect(actions.done).toHaveBeenCalledWith(41);
    await waitFor(() => expect(onClose).toHaveBeenCalled());
});

test('Done keeps the sheet open when the action fails', async () => {
    const { actions, onClose } = setup(false);
    click('Done');
    await waitFor(() => expect(actions.done).toHaveBeenCalled());
    expect(onClose).not.toHaveBeenCalled();
});

test('Dismiss needs Yes, then closes on success; No cancels', async () => {
    const { actions, onClose } = setup();
    click('Dismiss');
    click('No');
    expect(actions.dismiss).not.toHaveBeenCalled();
    click('Dismiss');
    click('Yes');
    expect(actions.dismiss).toHaveBeenCalledWith(41);
    await waitFor(() => expect(onClose).toHaveBeenCalled());
});

test('a Later pick snoozes then closes', async () => {
    const { actions, onClose } = setup();
    click('Later');
    click('Next week');
    expect(actions.snooze.mock.calls[0][0]).toBe(41);
    expect(typeof actions.snooze.mock.calls[0][1]).toBe('string');
    await waitFor(() => expect(onClose).toHaveBeenCalled());
});

test('+ Tag offers Create tag and only tags the reminder lacks; a pick adds it', async () => {
    const { actions } = setup();
    click('+ Tag');
    expect(screen.getByRole('button', { name: 'Create tag' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Home' })).toBeNull();
    click('Errands');
    expect(actions.addTag).toHaveBeenCalledWith(41, 'Errands');
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Create tag' })).toBeNull());
});

test('Edit calls onEdit with the reminder', () => {
    const { onEdit } = setup();
    click('Edit');
    expect(onEdit).toHaveBeenCalledWith(reminder);
});

test('Close and Escape call onClose', () => {
    const { onClose } = setup();
    click('Close');
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(2);
});
