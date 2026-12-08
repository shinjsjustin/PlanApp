import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import NewCardForm from './NewCardForm';

const TAGS = [{ id: 1, name: 'Errands' }];

const setup = () => {
    const onSubmit = jest.fn();
    const onDirtyChange = jest.fn();
    render(<NewCardForm allTags={TAGS} onSubmit={onSubmit} onCancel={jest.fn()} onDirtyChange={onDirtyChange} />);
    return { onSubmit, onDirtyChange };
};
const fill = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const save = () => screen.getByRole('button', { name: 'Save' });

test('Save is disabled until a title is typed', () => {
    setup();
    expect(save().disabled).toBe(true);
    fill('Title', 'Buy milk');
    expect(save().disabled).toBe(false);
});

test('Save submits the title, date, time and picked tags', () => {
    const { onSubmit } = setup();
    fill('Title', ' Buy milk ');
    fill('Date', '2026-12-10');
    fill('Time', '09:30');
    fireEvent.click(screen.getByRole('button', { name: 'Add tag' }));
    fireEvent.click(screen.getByRole('button', { name: 'Errands' }));
    fireEvent.click(save());
    expect(onSubmit).toHaveBeenCalledWith({
        title: 'Buy milk',
        dueDate: '2026-12-10',
        dueTime: '09:30',
        tags: ['Errands'],
    });
});

test('a picked tag can be removed before saving', () => {
    const { onSubmit } = setup();
    fill('Title', 'A');
    fireEvent.click(screen.getByRole('button', { name: 'Add tag' }));
    fireEvent.click(screen.getByRole('button', { name: 'Errands' }));
    fireEvent.click(screen.getByRole('button', { name: 'Remove Errands' }));
    fireEvent.click(save());
    expect(onSubmit).toHaveBeenCalledWith({ title: 'A' });
});

test('a time without a date is refused with a message and no submit', () => {
    const { onSubmit } = setup();
    fill('Title', 'A');
    fill('Time', '09:30');
    fireEvent.click(save());
    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByRole('alert').textContent).toMatch(/date/i);
});

test('changing any field reports dirty', () => {
    const { onDirtyChange } = setup();
    expect(onDirtyChange).toHaveBeenLastCalledWith(false);
    fill('Time', '09:30');
    expect(onDirtyChange).toHaveBeenLastCalledWith(true);
});
