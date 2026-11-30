import { renderHook, act, waitFor } from '@testing-library/react';

import useProjectOverview from './useProjectOverview';
import { api } from '../lib/api';

jest.mock('../lib/api');

const PATH = '/projects/7/overview';
const BASE = '/projects/7';
const LOADED = {
    purpose: 'Ship it',
    purposeUpdatedAt: '2026-01-01T00:00:00.000Z',
    blockers: [{ id: 1, title: 'Wait', detail: null }],
    frontierSequenceId: null,
    latestNote: null,
    changes: [],
};
const RELOADED = { ...LOADED, purpose: 'New' };

const mountReady = async () => {
    api.get.mockResolvedValue(LOADED);
    const hook = renderHook(() => useProjectOverview(7));
    await waitFor(() => expect(hook.result.current.status).toBe('ready'));
    return hook;
};

beforeEach(() => {
    jest.resetAllMocks();
});

describe('useProjectOverview', () => {
    it('loads: loading, then ready with the overview data', async () => {
        api.get.mockResolvedValue(LOADED);
        const { result } = renderHook(() => useProjectOverview(7));

        expect(result.current.status).toBe('loading');
        await waitFor(() => expect(result.current.status).toBe('ready'));
        expect(api.get).toHaveBeenCalledWith(PATH);
        expect(result.current.data).toEqual(LOADED);
        expect(result.current.error).toBeNull();
    });

    it('sets status error with the message when the load fails', async () => {
        api.get.mockRejectedValue(new Error('down'));
        const { result } = renderHook(() => useProjectOverview(7));

        await waitFor(() => expect(result.current.status).toBe('error'));
        expect(result.current.error).toBe('down');
    });

    it.each([
        ['setPurpose', ['Goal'], 'put', `${BASE}/purpose`, { purpose: 'Goal' }],
        ['addBlocker', [{ title: 'T', detail: 'D' }], 'post', `${BASE}/blockers`, { title: 'T', detail: 'D' }],
        ['editBlocker', [4, { title: 'T2', detail: null }], 'patch', `${BASE}/blockers/4`, { title: 'T2', detail: null }],
    ])('%s sends the exact body then reloads', async (name, args, method, path, body) => {
        const hook = await mountReady();
        api[method].mockResolvedValue({});
        api.get.mockResolvedValue(RELOADED);

        await act(() => hook.result.current[name](...args));

        expect(api[method]).toHaveBeenCalledWith(path, body);
        expect(api.get).toHaveBeenCalledTimes(2);
        expect(hook.result.current.data).toEqual(RELOADED);
    });

    it('clearBlocker posts with no body then reloads', async () => {
        const hook = await mountReady();
        api.post.mockResolvedValue({});
        api.get.mockResolvedValue(RELOADED);

        await act(() => hook.result.current.clearBlocker(4));

        expect(api.post).toHaveBeenCalledTimes(1);
        expect(api.post.mock.calls[0]).toEqual([`${BASE}/blockers/4/clear`]);
        expect(hook.result.current.data).toEqual(RELOADED);
    });

    it('reload re-fetches', async () => {
        const hook = await mountReady();
        api.get.mockResolvedValue(RELOADED);

        await act(() => hook.result.current.reload());

        expect(hook.result.current.data).toEqual(RELOADED);
    });

    it('a failed write keeps the old data, stays ready and sets the error', async () => {
        const hook = await mountReady();
        api.put.mockRejectedValue(new Error('too long'));

        await act(() => hook.result.current.setPurpose('x'));

        expect(hook.result.current.data).toEqual(LOADED);
        expect(hook.result.current.status).toBe('ready');
        expect(hook.result.current.error).toBe('too long');
        expect(api.get).toHaveBeenCalledTimes(1);
    });

    it('a later successful write clears the error', async () => {
        const hook = await mountReady();
        api.put.mockRejectedValueOnce(new Error('too long'));
        api.put.mockResolvedValueOnce({});
        await act(() => hook.result.current.setPurpose('x'));

        await act(() => hook.result.current.setPurpose('y'));

        expect(hook.result.current.error).toBeNull();
    });
});
