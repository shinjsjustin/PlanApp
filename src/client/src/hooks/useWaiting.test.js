import { act, renderHook, waitFor } from '@testing-library/react';

import useWaiting from './useWaiting';
import { api, ApiError } from '../lib/api';

jest.mock('../lib/api', () => {
    const actual = jest.requireActual('../lib/api');

    return { ...actual, api: { get: jest.fn(), post: jest.fn(), delete: jest.fn() } };
});

const gate = { id: 'g1', title: 'Plan the week', kind: 'plan', status: 'open' };
const card = { id: 'venue', title: 'Pick a venue', status: 'open' };
const payload = (overrides = {}) => ({
    timeZone: 'America/Chicago',
    gates: [gate],
    cards: [card],
    tray: { lines: [], autoSendAt: null, lastBatch: null },
    ...overrides,
});

const deferred = () => {
    let settle;
    const promise = new Promise((resolve, reject) => {
        settle = { resolve, reject };
    });

    return { promise, ...settle };
};

beforeEach(() => {
    jest.clearAllMocks();
    api.post.mockResolvedValue({});
    api.delete.mockResolvedValue({});
});

afterEach(() => {
    jest.useRealTimers();
});

test('GETs /waiting on mount, starting in loading, then exposes the payload', async () => {
    api.get.mockResolvedValue(payload());

    const { result } = renderHook(() => useWaiting());

    expect(result.current.status).toBe('loading');
    await waitFor(() => expect(result.current.status).toBe('ready'));

    expect(api.get).toHaveBeenCalledWith('/waiting');
    expect(result.current.timeZone).toBe('America/Chicago');
    expect(result.current.gates).toEqual([gate]);
    expect(result.current.cards).toEqual([card]);
    expect(result.current.tray).toEqual(payload().tray);
    expect(result.current.error).toBeNull();
});

test('a failed load sets status error with the message', async () => {
    api.get.mockRejectedValue(new ApiError('Could not reach the server.', 0));

    const { result } = renderHook(() => useWaiting());
    await waitFor(() => expect(result.current.status).toBe('error'));

    expect(result.current.error).toBe('Could not reach the server.');
});

test('only the latest request writes state', async () => {
    const old = deferred();
    const fresh = deferred();
    api.get.mockReturnValueOnce(old.promise).mockReturnValueOnce(fresh.promise);

    const { result } = renderHook(() => useWaiting());
    act(() => {
        window.dispatchEvent(new Event('focus'));
    });

    await act(async () => {
        fresh.resolve(payload({ timeZone: 'Asia/Tokyo' }));
    });
    await act(async () => {
        old.resolve(payload({ timeZone: 'Europe/Paris' }));
    });

    expect(result.current.timeZone).toBe('Asia/Tokyo');
});

test('reloads every 60 seconds, keeping the old data on screen', async () => {
    jest.useFakeTimers();
    api.get.mockResolvedValue(payload());

    const { result } = renderHook(() => useWaiting());
    await act(async () => {});
    expect(api.get).toHaveBeenCalledTimes(1);

    await act(async () => {
        jest.advanceTimersByTime(59999);
    });
    expect(api.get).toHaveBeenCalledTimes(1);

    api.get.mockReturnValueOnce(new Promise(() => {}));
    await act(async () => {
        jest.advanceTimersByTime(1);
    });
    expect(api.get).toHaveBeenCalledTimes(2);
    expect(result.current.status).toBe('ready');
    expect(result.current.cards).toEqual([card]);
});

test('reloads on window focus', async () => {
    api.get.mockResolvedValue(payload());
    renderHook(() => useWaiting());
    await waitFor(() => expect(api.get).toHaveBeenCalledTimes(1));

    await act(async () => {
        window.dispatchEvent(new Event('focus'));
    });

    expect(api.get).toHaveBeenCalledTimes(2);
});

test('stops the timer and focus listener on unmount', async () => {
    jest.useFakeTimers();
    api.get.mockResolvedValue(payload());

    const { unmount } = renderHook(() => useWaiting());
    await act(async () => {});
    unmount();

    window.dispatchEvent(new Event('focus'));
    jest.advanceTimersByTime(180000);

    expect(api.get).toHaveBeenCalledTimes(1);
});

test.each([
    ['green', () => ['g 1', 'green'], '/waiting/gates/g%201/press', { choice: 'green' }],
    ['hold', () => ['g1', 'hold', 'ignored'], '/waiting/gates/g1/press', { choice: 'hold' }],
    ['reject', () => ['g1', 'reject', 'Too costly'], '/waiting/gates/g1/press', { choice: 'reject', reason: 'Too costly' }],
])('press %s posts the exact body then reloads', async (_label, args, path, body) => {
    api.get.mockResolvedValue(payload());
    const { result } = renderHook(() => useWaiting());
    await waitFor(() => expect(result.current.status).toBe('ready'));

    await act(async () => {
        await result.current.press(...args());
    });

    expect(api.post).toHaveBeenCalledWith(path, body);
    expect(api.get).toHaveBeenCalledTimes(2);
});

test.each([
    ['done', (r) => r.done('a/b'), '/waiting/cards/a%2Fb/done', {}],
    ['reply', (r) => r.reply('venue', 'Yes please'), '/waiting/cards/venue/reply', { text: 'Yes please' }],
    [
        'later',
        (r) => r.later('venue', '2026-11-02T09:00:00.000Z'),
        '/waiting/cards/venue/later',
        { until: '2026-11-02T09:00:00.000Z' },
    ],
])('%s posts the exact body then reloads, and the card leaves the list', async (_label, call, path, body) => {
    api.get.mockResolvedValueOnce(payload());
    const { result } = renderHook(() => useWaiting());
    await waitFor(() => expect(result.current.status).toBe('ready'));

    api.get.mockResolvedValueOnce(payload({ cards: [] }));
    await act(async () => {
        await call(result.current);
    });

    expect(api.post).toHaveBeenCalledWith(path, body);
    expect(api.get).toHaveBeenCalledTimes(2);
    expect(result.current.cards).toEqual([]);
});

test('a failed action rejects with the ApiError and does not reload', async () => {
    api.get.mockResolvedValue(payload());
    const { result } = renderHook(() => useWaiting());
    await waitFor(() => expect(result.current.status).toBe('ready'));

    api.post.mockRejectedValue(new ApiError('gate_closed', 409));
    let caught;
    await act(async () => {
        caught = await result.current.press('g1', 'green').catch((err) => err);
    });

    expect(caught).toBeInstanceOf(ApiError);
    expect(caught.message).toBe('gate_closed');
    expect(api.get).toHaveBeenCalledTimes(1);
});

test('undo DELETEs the encoded tray line then reloads', async () => {
    api.get.mockResolvedValue(payload());
    const { result } = renderHook(() => useWaiting());
    await waitFor(() => expect(result.current.status).toBe('ready'));

    await act(async () => {
        await result.current.undo('a/b');
    });

    expect(api.delete).toHaveBeenCalledWith('/waiting/tray/a%2Fb');
    expect(api.get).toHaveBeenCalledTimes(2);
});

test('send POSTs /waiting/tray/send with {} then reloads', async () => {
    api.get.mockResolvedValue(payload());
    const { result } = renderHook(() => useWaiting());
    await waitFor(() => expect(result.current.status).toBe('ready'));

    await act(async () => {
        await result.current.send();
    });

    expect(api.post).toHaveBeenCalledWith('/waiting/tray/send', {});
    expect(api.get).toHaveBeenCalledTimes(2);
});

test.each([
    ['undo', (w) => w.undo(3), 'delete'],
    ['send', (w) => w.send(), 'post'],
])('a failed %s rejects with the ApiError and does not reload', async (_name, call, method) => {
    api.get.mockResolvedValue(payload());
    const { result } = renderHook(() => useWaiting());
    await waitFor(() => expect(result.current.status).toBe('ready'));

    api[method].mockRejectedValue(new ApiError('tray_empty', 409));
    let caught;
    await act(async () => {
        caught = await call(result.current).catch((err) => err);
    });

    expect(caught).toBeInstanceOf(ApiError);
    expect(caught.message).toBe('tray_empty');
    expect(api.get).toHaveBeenCalledTimes(1);
});

test.each([
    ['create', (w) => w.create({ title: 'Call Sam', tags: ['home'] }), 'post', '/waiting/cards', { title: 'Call Sam', tags: ['home'] }],
    ['addTag', (w) => w.addTag('a/b', 'home'), 'post', '/waiting/cards/a%2Fb/tags', { name: 'home' }],
])('%s sends the exact request then reloads', async (_label, call, method, path, body) => {
    api.get.mockResolvedValue(payload());
    const { result } = renderHook(() => useWaiting());
    await waitFor(() => expect(result.current.status).toBe('ready'));

    await act(async () => {
        await call(result.current);
    });

    expect(api[method]).toHaveBeenCalledWith(path, body);
    expect(api.get).toHaveBeenCalledTimes(2);
});

test('removeTag DELETEs the encoded card and tag then reloads', async () => {
    api.get.mockResolvedValue(payload());
    const { result } = renderHook(() => useWaiting());
    await waitFor(() => expect(result.current.status).toBe('ready'));

    await act(async () => {
        await result.current.removeTag('a/b', 7);
    });

    expect(api.delete).toHaveBeenCalledWith('/waiting/cards/a%2Fb/tags/7');
    expect(api.get).toHaveBeenCalledTimes(2);
});

test.each([
    ['create', (w) => w.create({ title: 'x' }), 'post'],
    ['addTag', (w) => w.addTag('c', 'x'), 'post'],
    ['removeTag', (w) => w.removeTag('c', 1), 'delete'],
])('a failed %s rejects with the ApiError and does not reload', async (_name, call, method) => {
    api.get.mockResolvedValue(payload());
    const { result } = renderHook(() => useWaiting());
    await waitFor(() => expect(result.current.status).toBe('ready'));

    api[method].mockRejectedValue(new ApiError('bad_request', 400));
    let caught;
    await act(async () => {
        caught = await call(result.current).catch((err) => err);
    });

    expect(caught).toBeInstanceOf(ApiError);
    expect(api.get).toHaveBeenCalledTimes(1);
});
