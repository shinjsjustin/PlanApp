import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import WaitingCard from './WaitingCard';

const card = { id: 'c1', title: 'Pick venue', body: 'Choose one', link: 'https://x.test/a', weight: 'week', createdAt: '2000-01-01T00:00:00.000Z' };

const setup = (overrides = {}) => {
    const props = {
        card,
        now: new Date('2000-01-03T00:00:00.000Z'),
        onDone: jest.fn().mockResolvedValue(),
        onReply: jest.fn().mockResolvedValue(),
        onLater: jest.fn().mockResolvedValue(),
        ...overrides,
    };
    render(<ul><WaitingCard {...props} /></ul>);
    return props;
};

describe('WaitingCard', () => {
    test('shows the title, body, waited time and an Open link', () => {
        setup();
        expect(screen.getByText('Pick venue')).toBeInTheDocument();
        expect(screen.getByText('Choose one')).toBeInTheDocument();
        expect(screen.getByText(/^Waited /)).toBeInTheDocument();
        expect(screen.getByRole('link', { name: 'Open' })).toHaveAttribute('href', 'https://x.test/a');
    });

    test('has no Open link when the card has none', () => {
        setup({ card: { ...card, link: null } });
        expect(screen.queryByRole('link')).not.toBeInTheDocument();
    });

    test('Done calls onDone with the card id', async () => {
        const props = setup();
        await userEvent.click(screen.getByRole('button', { name: 'Done' }));
        expect(props.onDone).toHaveBeenCalledWith('c1');
    });

    test('Reply then Add to tray sends the trimmed text', async () => {
        const props = setup();
        await userEvent.click(screen.getByRole('button', { name: 'Reply' }));
        expect(screen.getByRole('button', { name: 'Add to tray' })).toBeDisabled();
        await userEvent.type(screen.getByLabelText('Your reply'), '  Hall B ');
        await userEvent.click(screen.getByRole('button', { name: 'Add to tray' }));
        expect(props.onReply).toHaveBeenCalledWith('c1', 'Hall B');
    });

    test('Later then Tomorrow sends the next-day nine o clock time', async () => {
        const props = setup();
        await userEvent.click(screen.getByRole('button', { name: 'Later' }));
        await userEvent.click(screen.getByRole('button', { name: 'Tomorrow' }));
        const [id, until] = props.onLater.mock.calls[0];
        expect(id).toBe('c1');
        expect(new Date(until).getHours()).toBe(9);
    });

    test.each([
        ['onDone', 'Done'],
        ['onReply', 'Reply'],
        ['onLater', 'Later'],
    ])('a rejected %s shows its message', async (prop, name) => {
        const props = setup({ [prop]: jest.fn().mockRejectedValue(new Error('Card is not open')) });
        await userEvent.click(screen.getByRole('button', { name }));
        if (prop === 'onReply') {
            await userEvent.type(screen.getByLabelText('Your reply'), 'x');
            await userEvent.click(screen.getByRole('button', { name: 'Add to tray' }));
        }
        if (prop === 'onLater') await userEvent.click(screen.getByRole('button', { name: 'Tomorrow' }));
        expect(await screen.findByRole('alert')).toHaveTextContent('Card is not open');
        expect(props[prop]).toHaveBeenCalled();
    });
});
