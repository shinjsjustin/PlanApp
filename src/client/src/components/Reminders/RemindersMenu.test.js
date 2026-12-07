import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import RemindersMenu from './RemindersMenu';

jest.mock('./PushButton', () => () => <p>Notifications</p>);

const SORTS = [{ value: 'due', label: 'Due' }, { value: 'created', label: 'Created' }];

const setup = () => {
    const handlers = { onView: jest.fn(), onPlace: jest.fn(), onSort: jest.fn() };
    render(
        <RemindersMenu
            places={[{ id: 1, name: 'Home' }]}
            placeValue=""
            sort="due"
            sorts={SORTS}
            allPlaces=""
            noPlace="none"
            {...handlers}
        />,
    );
    return handlers;
};

const openMenu = () => userEvent.click(screen.getByRole('button', { name: 'More' }));
const more = () => screen.getByRole('button', { name: 'More' });

describe('RemindersMenu', () => {
    test('is closed until More is pressed, then lists every entry', async () => {
        setup();
        expect(more()).toHaveAttribute('aria-expanded', 'false');
        expect(screen.queryByText('Notifications')).not.toBeInTheDocument();
        await openMenu();
        expect(more()).toHaveAttribute('aria-expanded', 'true');
        expect(screen.getByText('Notifications')).toBeInTheDocument();
        expect(screen.getByRole('link', { name: 'Shortcuts' })).toHaveAttribute('href', '/shortcuts');
        expect(screen.getByRole('button', { name: 'Snoozed' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'History' })).toBeInTheDocument();
        expect(screen.getByLabelText('Place')).toBeInTheDocument();
        expect(screen.getByLabelText('Sort')).toBeInTheDocument();
    });

    test.each(['Snoozed', 'History'])('picking %s calls onView with it and closes', async (name) => {
        const { onView } = setup();
        await openMenu();
        await userEvent.click(screen.getByRole('button', { name }));
        expect(onView).toHaveBeenCalledWith(name.toLowerCase());
        expect(more()).toHaveAttribute('aria-expanded', 'false');
    });

    test('picking a place calls onPlace and closes', async () => {
        const { onPlace } = setup();
        await openMenu();
        await userEvent.selectOptions(screen.getByLabelText('Place'), 'Home');
        expect(onPlace).toHaveBeenCalledWith('1');
        expect(screen.queryByLabelText('Place')).not.toBeInTheDocument();
    });

    test('picking a sort calls onSort and closes', async () => {
        const { onSort } = setup();
        await openMenu();
        await userEvent.selectOptions(screen.getByLabelText('Sort'), 'created');
        expect(onSort).toHaveBeenCalledWith('created');
        expect(more()).toHaveAttribute('aria-expanded', 'false');
    });

    test('Escape closes it', async () => {
        setup();
        await openMenu();
        await userEvent.keyboard('{Escape}');
        expect(more()).toHaveAttribute('aria-expanded', 'false');
    });
});
