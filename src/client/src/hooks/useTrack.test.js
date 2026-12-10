import { renderHook, act, waitFor } from '@testing-library/react';

import useTrack from './useTrack';
import { api } from '../lib/api';

jest.mock('../lib/api');

const ITEM = { id: 'c1', todoId: 5, dueDate: '2026-10-22' };
const TRAY_ENTRY = { todoId: 6, text: 'six' };
const BOARD = { today: '2026-10-20', tray: [TRAY_ENTRY], items: [ITEM] };

const mountReady = async () => {
    api.get.mockResolvedValue(BOARD);
    const hook = renderHook(() => useTrack());
    await waitFor(() => expect(hook.result.current.status).toBe('ready'));
    return hook;
};

beforeEach(() => {
    jest.resetAllMocks();
});

describe('useTrack', () => {
    it('starts loading, then reads GET /track into today, tray and items', async () => {
        api.get.mockResolvedValue(BOARD);
        const { result } = renderHook(() => useTrack());
        expect(result.current.status).toBe('loading');
        await waitFor(() => expect(result.current.status).toBe('ready'));
        expect(api.get).toHaveBeenCalledWith('/track');
        expect(result.current.today).toBe('2026-10-20');
        expect(result.current.tray).toEqual([TRAY_ENTRY]);
        expect(result.current.items).toEqual([ITEM]);
        expect(result.current.error).toBeNull();
    });

    it('sets error status and message when the load fails', async () => {
        api.get.mockRejectedValue(new Error('down'));
        const { result } = renderHook(() => useTrack());
        await waitFor(() => expect(result.current.status).toBe('error'));
        expect(result.current.error).toBe('down');
        expect(result.current.items).toEqual([]);
    });

    it.each([
        ['track', (h) => h.track(6, '2026-10-25'), 'post', ['/track/items', { todoId: 6, deadline: '2026-10-25' }]],
        ['move', (h) => h.move('c1', '2026-10-27'), 'patch', ['/track/items/c1', { deadline: '2026-10-27' }]],
        ['remove', (h) => h.remove('c1'), 'delete', ['/track/items/c1']],
        ['done', (h) => h.done('c1'), 'post', ['/track/items/c1/done', {}]],
    ])('%s sends the exact request, reloads and resolves true', async (_name, call, verb, args) => {
        const { result } = await mountReady();
        api[verb].mockResolvedValue({});
        api.get.mockClear();
        let answer;
        await act(async () => {
            answer = await call(result.current);
        });
        expect(api[verb]).toHaveBeenCalledWith(...args);
        expect(api.get).toHaveBeenCalledTimes(1);
        expect(answer).toBe(true);
    });

    it('resolves false with the server message and does not reload when a call fails', async () => {
        const { result } = await mountReady();
        api.patch.mockRejectedValue(new Error('Deadline is in the past'));
        api.get.mockClear();
        let answer;
        await act(async () => {
            answer = await result.current.move('c1', '2026-01-01');
        });
        expect(answer).toBe(false);
        expect(result.current.error).toBe('Deadline is in the past');
        expect(api.get).not.toHaveBeenCalled();
        expect(result.current.items).toEqual([ITEM]);
    });

    it('reloads when the window regains focus', async () => {
        const { result } = await mountReady();
        api.get.mockClear();
        api.get.mockResolvedValue({ today: '2026-10-21', tray: [TRAY_ENTRY, ITEM], items: [] });
        act(() => {
            window.dispatchEvent(new Event('focus'));
        });
        await waitFor(() => expect(result.current.items).toEqual([]));
        expect(result.current.today).toBe('2026-10-21');
        expect(api.get).toHaveBeenCalledWith('/track');
    });

    it('applies only the newest load when an older one answers last', async () => {
        const { result } = await mountReady();
        let releaseOld;
        api.get.mockImplementationOnce(() => new Promise((resolve) => { releaseOld = resolve; }));
        api.get.mockResolvedValueOnce({ today: '2026-10-20', tray: [], items: [{ id: 'new' }] });
        let older;
        await act(async () => {
            older = result.current.reload();
            await result.current.reload();
        });
        await act(async () => {
            releaseOld({ today: '2026-10-20', tray: [], items: [{ id: 'old' }] });
            await older;
        });
        expect(result.current.items).toEqual([{ id: 'new' }]);
    });
});
