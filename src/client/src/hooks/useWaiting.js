import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { api } from '../lib/api';

// Loads what is waiting for Justin (gates, cards, tray), keeps it fresh, and
// sends his answers. Only the latest request may write state: a slow answer
// must not replace a newer one.

const GENERIC_FAILURE = 'Something went wrong. Please try again.';
const POLL_MS = 60000;

const EMPTY_LIST = [];
const EMPTY_TRAY = { lines: EMPTY_LIST, autoSendAt: null, lastBatch: null };

const messageOf = (err) => err?.message || GENERIC_FAILURE;

const listOf = (value) => (Array.isArray(value) ? value : EMPTY_LIST);

const INITIAL_STATE = {
    status: 'loading',
    timeZone: null,
    gates: EMPTY_LIST,
    cards: EMPTY_LIST,
    tray: EMPTY_TRAY,
    error: null,
};

const useWaiting = () => {
    const [state, setState] = useState(INITIAL_STATE);
    const latest = useRef(0);

    // Later loads keep the old data on screen; a failure only sets the error.
    const load = useCallback(async () => {
        latest.current += 1;
        const request = latest.current;

        try {
            const payload = await api.get('/waiting');

            if (request !== latest.current) return;
            setState({
                status: 'ready',
                timeZone: payload?.timeZone ?? null,
                gates: listOf(payload?.gates),
                cards: listOf(payload?.cards),
                tray: payload?.tray ?? EMPTY_TRAY,
                error: null,
            });
        } catch (err) {
            if (request !== latest.current) return;
            setState((prev) => ({ ...prev, status: 'error', error: messageOf(err) }));
        }
    }, []);

    useEffect(() => {
        load();
        const timer = setInterval(load, POLL_MS);
        window.addEventListener('focus', load);

        return () => {
            clearInterval(timer);
            window.removeEventListener('focus', load);
            // Drops any answer still in flight.
            latest.current += 1;
        };
    }, [load]);

    // Each action rejects with the ApiError so the panel can show it.
    const send = useCallback(
        async (path, body) => {
            await api.post(path, body);
            await load();
        },
        [load]
    );

    const press = useCallback(
        (gateId, choice, reason) =>
            send(`/waiting/gates/${encodeURIComponent(gateId)}/press`, choice === 'reject' ? { choice, reason } : { choice }),
        [send]
    );
    const done = useCallback((cardId) => send(`/waiting/cards/${encodeURIComponent(cardId)}/done`, {}), [send]);
    const reply = useCallback(
        (cardId, text) => send(`/waiting/cards/${encodeURIComponent(cardId)}/reply`, { text }),
        [send]
    );
    const later = useCallback(
        (cardId, until) => send(`/waiting/cards/${encodeURIComponent(cardId)}/later`, { until }),
        [send]
    );

    return useMemo(() => ({ ...state, press, done, reply, later }), [state, press, done, reply, later]);
};

export default useWaiting;
