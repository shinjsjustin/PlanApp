import { renderHook, act, waitFor } from '@testing-library/react';

import useBody from './useBody';
import { api } from '../lib/api';

jest.mock('../lib/api');

const ROW = { id: 1, name: 'Row' };
const SQUAT = { id: 2, name: 'Squat' };
const OLD = { id: 3, name: 'Old' };
const COLD = { area: 'biceps', level: 0, daysSince: null };
const LIT = { area: 'biceps', level: 1, daysSince: 0 };

const BEFORE = { today: '2026-10-29', areas: [COLD], cards: [ROW], archived: [OLD] };
const AFTER = { today: '2026-10-30', areas: [LIT], cards: [ROW, SQUAT], archived: [] };

const dataOf = ({ today, areas, cards, archived }) => ({ today, areas, cards, archived });

const mountReady = async () => {
    api.get.mockResolvedValue(BEFORE);
    const hook = renderHook(() => useBody());
    await waitFor(() => expect(hook.result.current.status).toBe('ready'));
    return hook;
};

beforeEach(() => {
    jest.resetAllMocks();
});

describe('useBody', () => {
    it('starts loading, then loads GET /body', async () => {
        api.get.mockResolvedValue(BEFORE);
        const { result } = renderHook(() => useBody());
        expect(result.current.status).toBe('loading');
        expect(dataOf(result.current)).toEqual({ today: null, areas: [], cards: [], archived: [] });
        await waitFor(() => expect(result.current.status).toBe('ready'));
        expect(api.get).toHaveBeenCalledWith('/body');
        expect(dataOf(result.current)).toEqual(BEFORE);
        expect(result.current.error).toBeNull();
    });

    it('sets error status when the load fails', async () => {
        api.get.mockRejectedValue(new Error('down'));
        const { result } = renderHook(() => useBody());
        await waitFor(() => expect(result.current.status).toBe('error'));
        expect(result.current.error).toBe('down');
        expect(result.current.cards).toEqual([]);
    });

    it('keeps the data when a reload fails, and clears the error on the next success', async () => {
        const { result } = await mountReady();
        api.get.mockRejectedValueOnce(new Error('down'));
        let outcome;
        await act(async () => {
            outcome = await result.current.reload();
        });
        expect(outcome).toBe(false);
        expect(result.current.error).toBe('down');
        expect(dataOf(result.current)).toEqual(BEFORE);
        await act(() => result.current.reload());
        expect(result.current.error).toBeNull();
        expect(result.current.status).toBe('ready');
    });

    it('only the newest request updates state', async () => {
        let resolveOld;
        api.get.mockReturnValueOnce(new Promise((r) => { resolveOld = r; }));
        api.get.mockResolvedValueOnce(AFTER);
        const { result } = renderHook(() => useBody());
        await act(() => result.current.reload());
        await act(async () => resolveOld(BEFORE));
        expect(dataOf(result.current)).toEqual(AFTER);
    });

    it.each([
        [{ sets: 3, amount: 10, pounds: 25 }],
        [{ sets: 3, amount: 10, pounds: null }],
    ])('log posts exactly %p, reloads and resolves true', async (fields) => {
        const { result } = await mountReady();
        api.post.mockResolvedValue({});
        api.get.mockResolvedValue(AFTER);
        let outcome;
        await act(async () => {
            outcome = await result.current.log(1, { ...fields, on: '2026-01-01' });
        });
        expect(api.post.mock.calls).toEqual([['/body/cards/1/entries', fields]]);
        expect(api.get).toHaveBeenCalledTimes(2);
        expect(dataOf(result.current)).toEqual(AFTER);
        expect(outcome).toBe(true);
    });

    const FIELDS = { name: 'Row', measure: 'reps', main: ['upper-back'], secondary: ['biceps'] };

    it.each([
        ['addCard', (r) => r.addCard(FIELDS), 'post', ['/body/cards', FIELDS]],
        ['editCard', (r) => r.editCard(1, FIELDS), 'patch', ['/body/cards/1', FIELDS]],
        ['archive', (r) => r.archive(1), 'post', ['/body/cards/1/archive']],
        ['restore', (r) => r.restore(3), 'post', ['/body/cards/3/restore']],
    ])('%s sends the right call, reloads and resolves true', async (_name, call, method, sent) => {
        const { result } = await mountReady();
        api[method].mockResolvedValue({});
        api.get.mockResolvedValue(AFTER);
        let outcome;
        await act(async () => {
            outcome = await call(result.current);
        });
        expect(api[method].mock.calls).toEqual([sent]);
        expect(api.get).toHaveBeenCalledTimes(2);
        expect(dataOf(result.current)).toEqual(AFTER);
        expect(outcome).toBe(true);
    });

    it.each([
        ['addCard', (r) => r.addCard(FIELDS), 'post'],
        ['editCard', (r) => r.editCard(1, FIELDS), 'patch'],
        ['archive', (r) => r.archive(1), 'post'],
        ['restore', (r) => r.restore(3), 'post'],
    ])('a refused %s keeps the data, sets error and resolves false', async (_name, call, method) => {
        const { result } = await mountReady();
        api[method].mockRejectedValue(new Error('taken'));
        let outcome;
        await act(async () => {
            outcome = await call(result.current);
        });
        expect(outcome).toBe(false);
        expect(api.get).toHaveBeenCalledTimes(1);
        expect(dataOf(result.current)).toEqual(BEFORE);
        expect(result.current.error).toBe('taken');
    });

    it('seed posts without a body, reloads and resolves true', async () => {
        const { result } = await mountReady();
        api.post.mockResolvedValue({});
        api.get.mockResolvedValue(AFTER);
        let outcome;
        await act(async () => {
            outcome = await result.current.seed();
        });
        expect(api.post.mock.calls).toEqual([['/body/seed']]);
        expect(api.get).toHaveBeenCalledTimes(2);
        expect(dataOf(result.current)).toEqual(AFTER);
        expect(outcome).toBe(true);
    });

    it.each([
        ['log', (r) => r.log(1, { sets: 3, amount: 10, pounds: null })],
        ['seed', (r) => r.seed()],
    ])('a failed %s keeps the data, sets error and resolves false', async (_name, call) => {
        const { result } = await mountReady();
        api.post.mockRejectedValue(new Error('nope'));
        let outcome;
        await act(async () => {
            outcome = await call(result.current);
        });
        expect(outcome).toBe(false);
        expect(api.get).toHaveBeenCalledTimes(1);
        expect(dataOf(result.current)).toEqual(BEFORE);
        expect(result.current.error).toBe('nope');
        expect(result.current.status).toBe('ready');
    });

    it.each([
        ['log', (r) => r.log(1, { sets: 3, amount: 10, pounds: null })],
        ['seed', (r) => r.seed()],
    ])('a saved %s whose reload fails resolves true and says it was saved', async (_name, call) => {
        const { result } = await mountReady();
        api.post.mockResolvedValue({});
        api.get.mockRejectedValue(new Error('down'));
        let outcome;
        await act(async () => {
            outcome = await call(result.current);
        });
        expect(outcome).toBe(true);
        expect(dataOf(result.current)).toEqual(BEFORE);
        expect(result.current.error).toBe('Saved, but the page could not refresh. Reload to see it.');
    });

    it('a saved log resolves true when a newer request overtakes its reload', async () => {
        const { result } = await mountReady();
        api.post.mockResolvedValue({});
        let resolveOld;
        api.get.mockReturnValueOnce(new Promise((r) => { resolveOld = r; }));
        api.get.mockResolvedValueOnce(AFTER);
        let pending;
        await act(async () => {
            pending = result.current.log(1, { sets: 3, amount: 10, pounds: null });
        });
        await act(() => result.current.reload());
        await act(async () => resolveOld(BEFORE));
        await expect(pending).resolves.toBe(true);
        expect(dataOf(result.current)).toEqual(AFTER);
    });

    it('answers true to a log that saves once unmounted', async () => {
        const { result, unmount } = await mountReady();
        let resolve;
        api.post.mockReturnValue(new Promise((r) => { resolve = r; }));
        const pending = result.current.log(1, { sets: 1, amount: 1, pounds: null });
        unmount();
        resolve({});
        await expect(pending).resolves.toBe(true);
    });
});
