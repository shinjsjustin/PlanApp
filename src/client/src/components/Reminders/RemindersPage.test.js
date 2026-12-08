import React from 'react';
import { render, screen, within, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import RemindersPage from './RemindersPage';
import { api, ApiError } from '../../lib/api';

jest.mock('../../lib/api', () => {
    const actual = jest.requireActual('../../lib/api');
    return { ...actual, api: { get: jest.fn(), post: jest.fn(), delete: jest.fn() } };
});
jest.mock('./PushButton', () => () => <p>push button</p>);

const ERRANDS = { id: 1, name: 'Errands' };
const HOME = { id: 2, name: 'Home' };

// 37 cards: odd ones are Bourne's, multiples of 3 carry Errands, of 5 carry Home.
const CARD_COUNT = 37;
const makeCards = () => Array.from({ length: CARD_COUNT }, (_, index) => {
    const n = index + 1;
    return {
        id: `c${n}`, title: `Card ${n}`, owner: n % 2 === 0 ? 'justin' : 'bourne', weight: 'normal',
        body: null, link: null, dueDate: null, dueTime: null, createdAt: '2026-12-01T10:00:00.000Z',
        tags: [...(n % 3 === 0 ? [ERRANDS] : []), ...(n % 5 === 0 ? [HOME] : [])],
    };
});

const GATE = {
    id: 'g1', title: 'Plan the trip', area: 'Travel', outcome: null, ahead: 'Book flights',
    ifNothing: 'Keep the dates', closesAt: '2999-01-01T17:00:00.000Z',
};

let payload;

const stubNarrow = (isNarrow) => {
    window.matchMedia = jest.fn().mockReturnValue({
        matches: isNarrow, addEventListener: jest.fn(), removeEventListener: jest.fn(),
    });
};

beforeEach(() => {
    jest.clearAllMocks();
    payload = {
        timeZone: 'America/Los_Angeles', gates: [], cards: makeCards(),
        tray: { lines: [], autoSendAt: null, lastBatch: null },
    };
    api.get.mockImplementation(async () => payload);
    api.post.mockResolvedValue({});
    api.delete.mockResolvedValue({});
});

afterEach(() => delete window.matchMedia);

const renderLoaded = async () => {
    render(<RemindersPage />);
    await screen.findByText('Card 1');
};
const cardCount = () => screen.queryAllByRole('button', { name: 'Done' }).length;

describe('RemindersPage', () => {
    test('loads only the waiting list, never reminders or places', async () => {
        await renderLoaded();
        expect(api.get.mock.calls.every(([path]) => path === '/waiting')).toBe(true);
        expect(api.get).toHaveBeenCalledWith('/waiting');
    });

    test('shows every card with no See all cap', async () => {
        await renderLoaded();
        expect(cardCount()).toBe(CARD_COUNT);
        expect(screen.queryByRole('button', { name: /See all|Show/ })).not.toBeInTheDocument();
    });

    test('tapping a tag pill leaves only the cards with that tag, and again clears it', async () => {
        await renderLoaded();
        await userEvent.click(screen.getByRole('button', { name: 'Errands (12)' }));
        expect(cardCount()).toBe(12);
        expect(screen.getByText('Card 3')).toBeInTheDocument();
        expect(screen.queryByText('Card 4')).not.toBeInTheDocument();
        await userEvent.click(screen.getByRole('button', { name: 'Errands (12)' }));
        expect(cardCount()).toBe(CARD_COUNT);
    });

    test('No tag leaves the 20 untagged cards', async () => {
        await renderLoaded();
        await userEvent.click(screen.getByRole('button', { name: 'No tag (20)' }));
        expect(cardCount()).toBe(20);
    });

    test('typing in search leaves only matching titles', async () => {
        await renderLoaded();
        await userEvent.type(screen.getByLabelText('Search'), 'card 12');
        expect(cardCount()).toBe(1);
        expect(screen.getByText('Card 12')).toBeInTheDocument();
    });

    test('search also matches tag names', async () => {
        await renderLoaded();
        await userEvent.type(screen.getByLabelText('Search'), 'home');
        expect(cardCount()).toBe(7);
    });

    test('+ New then Save posts the form body to /waiting/cards and closes the dialog', async () => {
        await renderLoaded();
        await userEvent.click(screen.getByRole('button', { name: '+ New' }));
        const dialog = screen.getByRole('dialog');
        await userEvent.type(within(dialog).getByLabelText('Title'), 'Buy milk');
        await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
        await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
        expect(api.post).toHaveBeenCalledWith('/waiting/cards', { title: 'Buy milk' });
    });

    test('a failed save keeps the dialog open', async () => {
        api.post.mockRejectedValue(new ApiError('nope', 500));
        await renderLoaded();
        await userEvent.click(screen.getByRole('button', { name: '+ New' }));
        await userEvent.type(screen.getByLabelText('Title'), 'Buy milk');
        await userEvent.click(screen.getByRole('button', { name: 'Save' }));
        expect(await screen.findByText('Could not save the card. Please try again.')).toBeInTheDocument();
        expect(screen.getByRole('dialog')).toBeInTheDocument();
    });

    test('tagging a card posts the tag name and removing one deletes it', async () => {
        await renderLoaded();
        const card = screen.getByText('Card 6').closest('li');
        await userEvent.click(within(card).getByRole('button', { name: 'Remove tag Errands' }));
        expect(api.delete).toHaveBeenCalledWith('/waiting/cards/c6/tags/1');
        await userEvent.click(within(card).getByRole('button', { name: '+ Tag' }));
        await userEvent.click(within(card).getByRole('button', { name: 'Home' }));
        expect(api.post).toHaveBeenCalledWith('/waiting/cards/c6/tags', { name: 'Home' });
    });

    test('shows the load error as an alert', async () => {
        api.get.mockRejectedValue(new ApiError('Server down', 500));
        render(<RemindersPage />);
        expect(await screen.findByRole('alert')).toHaveTextContent('Server down');
    });

    describe.each([['desktop', false], ['phone', true]])('on %s', (_name, isNarrow) => {
        beforeEach(() => stubNarrow(isNarrow));

        test('has no lanes, Place, Sort, Snoozed or History controls', async () => {
            await renderLoaded();
            expect(screen.getByRole('heading', { name: 'Reminders' })).toBeInTheDocument();
            expect(screen.getByRole('heading', { name: 'WAITING ON YOU' })).toBeInTheDocument();
            ['Place', 'Sort'].forEach((label) => expect(screen.queryByLabelText(label)).not.toBeInTheDocument());
            ['Snoozed', 'History', 'Open', 'Today', 'Overdue'].forEach((name) => {
                expect(screen.queryByRole('button', { name })).not.toBeInTheDocument();
            });
            expect(screen.queryByText(/Nothing here/)).not.toBeInTheDocument();
        });

        test('header puts notifications and Shortcuts where the screen size says', async () => {
            await renderLoaded();
            expect(screen.queryByRole('button', { name: 'More' }) !== null).toBe(isNarrow);
            expect(screen.queryByText('push button') !== null).toBe(!isNarrow);
            expect(screen.queryByRole('link', { name: 'Shortcuts setup' }) !== null).toBe(!isNarrow);
        });

        test('Done on a card shows the Marked done toast only on phone', async () => {
            await renderLoaded();
            await userEvent.click(within(screen.getByText('Card 1').closest('li')).getByRole('button', { name: 'Done' }));
            expect(api.post).toHaveBeenCalledWith('/waiting/cards/c1/done', {});
            await waitFor(() => expect(screen.queryByRole('status') !== null).toBe(isNarrow));
            if (isNarrow) expect(screen.getByRole('status')).toHaveTextContent('Marked done');
        });
    });

    describe('gates', () => {
        const openGate = async () => {
            payload.gates = [GATE];
            await renderLoaded();
            await userEvent.click(screen.getByRole('button', { name: /Plan the trip/ }));
            return screen.getByRole('complementary');
        };

        test('tapping a gate shows what goes ahead', async () => {
            const panel = await openGate();
            expect(within(panel).getByText('Book flights')).toBeInTheDocument();
        });

        test('Green presses the gate and closes the panel', async () => {
            await openGate();
            await userEvent.click(screen.getByRole('button', { name: 'Green' }));
            expect(api.post).toHaveBeenCalledWith('/waiting/gates/g1/press', { choice: 'green' });
            await waitFor(() => expect(screen.queryByRole('complementary')).not.toBeInTheDocument());
        });
    });

    describe('tray bar', () => {
        test('shows the lines ready for Bourne and Undo deletes one', async () => {
            payload.tray = {
                lines: [{ id: 'l1', kind: 'done', title: 'Pick venue', replyText: null }],
                autoSendAt: new Date(Date.now() + 24 * 60 * 1000 - 1000).toISOString(), lastBatch: null,
            };
            await renderLoaded();
            await userEvent.click(screen.getByRole('button', { name: 'Open tray' }));
            await userEvent.click(screen.getByRole('button', { name: /Undo/ }));
            expect(api.delete).toHaveBeenCalledWith('/waiting/tray/l1');
        });
    });
});
