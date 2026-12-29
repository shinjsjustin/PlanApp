import { useCallback, useEffect, useRef, useState } from 'react';

import { api } from '../lib/api';

// Owns the body overview (areas and cards) and talks to /body. After every action
// the overview is reloaded, since one entry can relight many muscles; a failed
// call leaves it untouched and surfaces its message in `error`. Only the newest
// request may update state.

const GENERIC_FAILURE = 'Something went wrong. Please try again.';
const EMPTY = { today: null, areas: [], cards: [], archived: [] };

const useBody = () => {
    const [status, setStatus] = useState('loading');
    const [body, setBody] = useState(EMPTY);
    const [error, setError] = useState(null);
    const isMounted = useRef(true);
    const latestRequest = useRef(0);

    useEffect(() => {
        isMounted.current = true;
        return () => {
            isMounted.current = false;
        };
    }, []);

    // Resolves true only when this request's answer was applied.
    const reload = useCallback(async () => {
        latestRequest.current += 1;
        const requestId = latestRequest.current;
        const isStale = () => !isMounted.current || requestId !== latestRequest.current;
        try {
            const { today, areas, cards, archived } = await api.get('/body');
            if (isStale()) return false;
            setBody({ today, areas, cards, archived });
            setError(null);
            setStatus('ready');
            return true;
        } catch (err) {
            if (isStale()) return false;
            setError(err?.message || GENERIC_FAILURE);
            setStatus('error');
            return false;
        }
    }, []);

    useEffect(() => {
        reload();
    }, [reload]);

    const act = useCallback(async (call) => {
        try {
            await call();
        } catch (err) {
            if (isMounted.current) setError(err?.message || GENERIC_FAILURE);
            return false;
        }
        return reload();
    }, [reload]);

    const log = useCallback(
        (cardId, { sets, amount, pounds }) =>
            act(() => api.post(`/body/cards/${cardId}/entries`, { sets, amount, pounds })),
        [act],
    );
    const seed = useCallback(() => act(() => api.post('/body/seed')), [act]);

    return { status, ...body, error, reload, log, seed };
};

export default useBody;
