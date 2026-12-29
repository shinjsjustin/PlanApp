import { renderHook, act, waitFor } from '@testing-library/react';

import useBodyEntries from './useBodyEntries';
import { api } from '../lib/api';

jest.mock('../lib/api');

const E1 = { id: 90, cardId: 4, doneOn: '2026-10-20', sets: 3, amount: 10, pounds: 25 };
const E2 = { id: 91, cardId: 4, doneOn: '2026-10-10', sets: 2, amount: 8, pounds: null };
const FIELDS = { sets: 3, amount: 10, pounds: null, on: '2026-10-20' };
const SAVED = 'Saved, but the page could not refresh. Reload to see it.';

const ACTIONS = [
    ['add', (r) => r.add(FIELDS), 'post'],
    ['edit', (r) => r.edit(90, FIELDS), 'patch'],
    ['remove', (r) => r.remove(90), 'delete'],
];

const mountReady = async (entries = [E1, E2]) => {
    api.get.mockResolvedValue({ entries });
    const hook = renderHook(() => useBodyEntries(4));
    await waitFor(() => expect(hook.result.current.status).toBe('ready'));
    return hook;
};

const run = async (result, call) => {
    let outcome;
    await act(async () => {
        outcome = await call(result.current);
    });
    return outcome;
};

beforeEach(() => {
    jest.resetAllMocks();
});

describe('useBodyEntries', () => {
    it('starts loading, then loads GET /body/cards/:id/entries', async () => {
        api.get.mockResolvedValue({ entries: [E1, E2] });
        const { result } = renderHook(() => useBodyEntries(4));
        expect(result.current.status).toBe('loading');
        expect(result.current.entries).toEqual([]);
        await waitFor(() => expect(result.current.status).toBe('ready'));
        expect(api.get).toHaveBeenCalledWith('/body/cards/4/entries');
        expect(result.current.entries).toEqual([E1, E2]);
        expect(result.current.error).toBeNull();
    });

    it.each([
        [new Error('down'), 'down'],
        [{}, 'Something went wrong. Please try again.'],
    ])('a failed load (%p) sets error status', async (failure, message) => {
        api.get.mockRejectedValue(failure);
        const { result } = renderHook(() => useBodyEntries(4));
        await waitFor(() => expect(result.current.status).toBe('error'));
        expect(result.current.error).toBe(message);
    });

    it('reload answers false and keeps the entries on failure, then clears the error', async () => {
        const { result } = await mountReady();
        api.get.mockRejectedValueOnce(new Error('down'));
        expect(await run(result, (r) => r.reload())).toBe(false);
        expect(result.current.entries).toEqual([E1, E2]);
        expect(result.current.error).toBe('down');
        expect(await run(result, (r) => r.reload())).toBe(true);
        expect(result.current.error).toBeNull();
        expect(result.current.status).toBe('ready');
    });

    it.each([
        ['add', (r) => r.add({ ...FIELDS, id: 90 }), 'post', ['/body/cards/4/entries', FIELDS]],
        ['edit', (r) => r.edit(90, { ...FIELDS, id: 90 }), 'patch', ['/body/cards/4/entries/90', FIELDS]],
        ['remove', (r) => r.remove(90), 'delete', ['/body/cards/4/entries/90']],
    ])('%s sends exactly its call, reloads and resolves true', async (_name, call, method, sent) => {
        const { result } = await mountReady();
        api[method].mockResolvedValue({});
        api.get.mockResolvedValue({ entries: [E2] });
        expect(await run(result, call)).toBe(true);
        expect(api[method].mock.calls).toEqual([sent]);
        expect(result.current.entries).toEqual([E2]);
    });

    it.each(ACTIONS)('a refused %s keeps the entries and resolves false', async (_name, call, method) => {
        const { result } = await mountReady();
        api[method].mockRejectedValue(new Error('nope'));
        expect(await run(result, call)).toBe(false);
        expect(api.get).toHaveBeenCalledTimes(1);
        expect(result.current.entries).toEqual([E1, E2]);
        expect(result.current.error).toBe('nope');
        expect(result.current.status).toBe('ready');
    });

    it.each(ACTIONS)('a saved %s whose reload fails resolves true and says so', async (_name, call, method) => {
        const { result } = await mountReady();
        api[method].mockResolvedValue({});
        api.get.mockRejectedValue(new Error('down'));
        expect(await run(result, call)).toBe(true);
        expect(result.current.entries).toEqual([E1, E2]);
        expect(result.current.error).toBe(SAVED);
    });

    it('only the newest request updates state', async () => {
        let resolveOld;
        api.get.mockReturnValueOnce(new Promise((r) => { resolveOld = r; }));
        api.get.mockResolvedValueOnce({ entries: [E2] });
        const { result } = renderHook(() => useBodyEntries(4));
        await act(() => result.current.reload());
        await act(async () => resolveOld({ entries: [E1] }));
        expect(result.current.entries).toEqual([E2]);
    });

    it('answers true to an add that saves once unmounted', async () => {
        const { result, unmount } = await mountReady();
        let resolve;
        api.post.mockReturnValue(new Promise((r) => { resolve = r; }));
        const pending = result.current.add(FIELDS);
        unmount();
        resolve({});
        await expect(pending).resolves.toBe(true);
    });
});
