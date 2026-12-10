import { useCallback, useEffect, useRef, useState } from 'react';

import { api } from '../lib/api';

// Owns the Track board (today, Tray and items) and talks to /track. After every action the
// board is reloaded; a failed call surfaces its message in `error`. Only the newest load may
// update state, and the board reloads on window focus so items popped past their deadline
// return to the Tray.

const GENERIC_FAILURE = 'Something went wrong. Please try again.';

const useTrack = () => {
    const [loadStatus, setLoadStatus] = useState('loading');
    const [today, setToday] = useState(null);
    const [tray, setTray] = useState([]);
    const [items, setItems] = useState([]);
    const [error, setError] = useState(null);
    const isMounted = useRef(true);
    const latestRequest = useRef(0);

    useEffect(() => {
        isMounted.current = true;
        return () => {
            isMounted.current = false;
        };
    }, []);

    // Resolves 'ready' when applied, 'error' on failure, 'stale' after unmount
    // or when a newer request superseded it.
    const fetchBoard = useCallback(async () => {
        latestRequest.current += 1;
        const requestId = latestRequest.current;
        const isStale = () => !isMounted.current || requestId !== latestRequest.current;
        try {
            const board = await api.get('/track');
            if (isStale()) return 'stale';
            setToday(board.today);
            setTray(board.tray);
            setItems(board.items);
            setError(null);
            setLoadStatus('ready');
            return 'ready';
        } catch (err) {
            if (isStale()) return 'stale';
            setError(err?.message || GENERIC_FAILURE);
            setLoadStatus('error');
            return 'error';
        }
    }, []);

    useEffect(() => {
        fetchBoard();
    }, [fetchBoard]);

    useEffect(() => {
        window.addEventListener('focus', fetchBoard);
        return () => window.removeEventListener('focus', fetchBoard);
    }, [fetchBoard]);

    const reload = useCallback(async () => (await fetchBoard()) === 'ready', [fetchBoard]);

    const act = useCallback(async (call) => {
        try {
            await call();
        } catch (err) {
            if (isMounted.current) setError(err?.message || GENERIC_FAILURE);
            return false;
        }
        return reload();
    }, [reload]);

    const track = useCallback(
        (todoId, deadline) => act(() => api.post('/track/items', { todoId, deadline })),
        [act],
    );
    const move = useCallback(
        (id, deadline) => act(() => api.patch(`/track/items/${id}`, { deadline })),
        [act],
    );
    const remove = useCallback((id) => act(() => api.delete(`/track/items/${id}`)), [act]);
    const done = useCallback((id) => act(() => api.post(`/track/items/${id}/done`, {})), [act]);

    return { status: loadStatus, today, tray, items, error, reload, track, move, remove, done };
};

export default useTrack;
