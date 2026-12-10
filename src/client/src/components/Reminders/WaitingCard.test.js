import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import WaitingCard from './WaitingCard';
import { WEIGHT_TAGS } from '../../lib/waitingLabels';

const card = { id: 'c1', title: 'Pick venue', body: 'Choose one', link: 'https://x.test/a', weight: 'week', createdAt: '2000-01-01T00:00:00.000Z' };

const setup = (overrides = {}) => {
    const props = {
        card,
        now: new Date('2000-01-03T00:00:00.000Z'),
        onDone: jest.fn().mockResolvedValue(),
        onReply: jest.fn().mockResolvedValue(),
        onLater: jest.fn().mockResolvedValue(),
        onTag: jest.fn().mockResolvedValue(),
        onUntag: jest.fn().mockResolvedValue(),
        allTags: [{ id: 't1', name: 'home' }],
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

    describe('owner', () => {
        const justin = { ...card, id: 'j1', owner: 'justin', tags: [{ id: 't1', name: 'home' }], dueDate: '2030-05-06', dueTime: '14:30' };

        test('a justin card offers + Tag, Done, Reply and Later in that order, and no weight tag', async () => {
            const props = setup({ card: justin });
            const names = screen.getAllByRole('button').map((b) => b.textContent).filter((t) => ['+ Tag', 'Done', 'Reply', 'Later'].includes(t));
            expect(names).toEqual(['+ Tag', 'Done', 'Reply', 'Later']);
            expect(screen.queryByText(WEIGHT_TAGS.week)).not.toBeInTheDocument();
            await userEvent.click(screen.getByRole('button', { name: 'Done' }));
            expect(props.onDone).toHaveBeenCalledWith('j1');
        });

        test('Reply on a justin card sends the reply through onReply', async () => {
            const props = setup({ card: justin });
            await userEvent.click(screen.getByRole('button', { name: 'Reply' }));
            await userEvent.type(screen.getByLabelText('Your reply'), 'ok');
            await userEvent.click(screen.getByRole('button', { name: 'Add to tray' }));
            expect(props.onReply).toHaveBeenCalledWith('j1', 'ok');
        });

        test('a justin card shows its due date and time', () => {
            setup({ card: justin });
            expect(screen.getByText(/2030-05-06/)).toHaveTextContent('14:30');
        });

        test('a bourne card offers + Tag, Done, Reply and Later and shows its weight', () => {
            setup({ card: { ...card, owner: 'bourne' } });
            ['+ Tag', 'Done', 'Reply', 'Later'].forEach((name) => expect(screen.getByRole('button', { name })).toBeInTheDocument());
            expect(screen.getByText(WEIGHT_TAGS.week)).toBeInTheDocument();
        });

        test('+ Tag on a bourne card calls onTag and its tag remove calls onUntag', async () => {
            const bourne = { ...card, id: 'b1', owner: 'bourne', tags: [{ id: 't1', name: 'home' }] };
            const props = setup({ card: bourne });
            await userEvent.click(screen.getByRole('button', { name: 'Remove tag home' }));
            expect(props.onUntag).toHaveBeenCalledWith('b1', 't1');
            await userEvent.click(screen.getByRole('button', { name: '+ Tag' }));
            await userEvent.click(screen.getByRole('button', { name: 'home' }));
            expect(props.onTag).toHaveBeenCalledWith('b1', 'home');
        });

        test('each card names its owner, bourne by default', () => {
            const { unmount } = render(<ul><WaitingCard card={justin} now={new Date()} /></ul>);
            expect(screen.getByText('Justin')).toBeInTheDocument();
            unmount();
            render(<ul><WaitingCard card={card} now={new Date()} /></ul>);
            expect(screen.getByText('Bourne')).toBeInTheDocument();
        });

        test('+ Tag pick calls onTag and a tag remove calls onUntag', async () => {
            const props = setup({ card: justin });
            await userEvent.click(screen.getByRole('button', { name: 'Remove tag home' }));
            expect(props.onUntag).toHaveBeenCalledWith('j1', 't1');
            await userEvent.click(screen.getByRole('button', { name: '+ Tag' }));
            await userEvent.click(screen.getByRole('button', { name: 'home' }));
            expect(props.onTag).toHaveBeenCalledWith('j1', 'home');
        });
    });
});
