import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import TagPicker from './TagPicker';

const TAGS = [{ id: 1, name: 'Errands' }, { id: 2, name: 'Work' }];

const setup = () => {
    const onPick = jest.fn();
    const onCancel = jest.fn();
    render(<TagPicker tags={TAGS} onPick={onPick} onCancel={onCancel} />);
    return { onPick, onCancel };
};
const type = (text) => fireEvent.change(screen.getByLabelText('Tag name'), { target: { value: text } });

test('typing part of a known tag lists it and picking sends its exact name', () => {
    const { onPick } = setup();
    type('err');
    expect(screen.queryByRole('button', { name: 'Work' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Errands' }));
    expect(onPick).toHaveBeenCalledWith('Errands');
});

test('a new name offers Create tag with the trimmed name', () => {
    const { onPick } = setup();
    type('  Garden  ');
    fireEvent.click(screen.getByRole('button', { name: 'Create tag' }));
    expect(onPick).toHaveBeenCalledWith('Garden');
});

test('an exact existing name ignoring case offers no Create tag', () => {
    setup();
    type('work');
    expect(screen.queryByRole('button', { name: 'Create tag' })).toBeNull();
});

test('blank or over-32-character text offers no Create tag', () => {
    setup();
    type('   ');
    expect(screen.queryByRole('button', { name: 'Create tag' })).toBeNull();
    type('x'.repeat(33));
    expect(screen.queryByRole('button', { name: 'Create tag' })).toBeNull();
});

test('Cancel calls onCancel', () => {
    const { onCancel, onPick } = setup();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onCancel).toHaveBeenCalled();
    expect(onPick).not.toHaveBeenCalled();
});
