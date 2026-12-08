import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import RemindersMenu from './RemindersMenu';

jest.mock('./PushButton', () => () => <p>Notifications</p>);

const more = () => screen.getByRole('button', { name: 'More' });

describe('RemindersMenu', () => {
    test('is closed until More is pressed, then holds only Notifications and Shortcuts', async () => {
        render(<RemindersMenu />);
        expect(more()).toHaveAttribute('aria-expanded', 'false');
        expect(screen.queryByText('Notifications')).not.toBeInTheDocument();
        await userEvent.click(more());
        expect(more()).toHaveAttribute('aria-expanded', 'true');
        expect(screen.getByText('Notifications')).toBeInTheDocument();
        expect(screen.getByRole('link', { name: 'Shortcuts' })).toHaveAttribute('href', '/shortcuts');
        expect(screen.getAllByRole('button')).toHaveLength(1);
        expect(screen.queryByLabelText('Place')).not.toBeInTheDocument();
        expect(screen.queryByLabelText('Sort')).not.toBeInTheDocument();
    });

    test('Escape closes it', async () => {
        render(<RemindersMenu />);
        await userEvent.click(more());
        await userEvent.keyboard('{Escape}');
        expect(more()).toHaveAttribute('aria-expanded', 'false');
    });
});
