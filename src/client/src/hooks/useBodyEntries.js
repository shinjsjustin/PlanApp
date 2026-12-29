import { useCallback, useEffect, useRef, useState } from 'react';

import { api } from '../lib/api';
import { SAVED_NOT_REFRESHED } from './useBody';

// Owns one card's entries and talks to /body/cards/:id/entries. After every action
// the entries are reloaded; a failed call leaves them untouched and surfaces its
// message in `error`. An action answers whether it was saved, whatever its reload
// does, so no one saves it twice. Only the newest request may update state.

const GENERIC_FAILURE = 'Something went wrong. Please try again.';

const toBody = ({ sets, amount, pounds, on }) => ({ sets, amount, pounds, on });

const useBodyEntries = (cardId) => {
    const [status, setStatus] = useState('loading');
    const [entries, setEntries] = useState([]);
    const [error, setError] = useState(null);
    const isMounted = useRef(true);
    const latestRequest = useRef(0);
    const path = `/body/cards/${cardId}/entries`;

    useEffect(() => {
        isMounted.current = true;
        return () => {
            isMounted.current = false;
        };
    }, []);

    // Resolves true only when this request's answer was applied.
    const load = useCallback(async (failureMessage) => {
        latestRequest.current += 1;
        const requestId = latestRequest.current;
        const isStale = () => !isMounted.current || requestId !== latestRequest.current;
        try {
            const answer = await api.get(path);
            if (isStale()) return false;
            setEntries(answer.entries);
            setError(null);
            setStatus('ready');
            return true;
        } catch (err) {
            if (isStale()) return false;
            setError(failureMessage || err?.message || GENERIC_FAILURE);
            setStatus('error');
            return false;
        }
    }, [path]);
    const reload = useCallback(() => load(), [load]);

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
        await load(SAVED_NOT_REFRESHED);
        return true;
    }, [load]);

    const add = useCallback((fields) => act(() => api.post(path, toBody(fields))), [act, path]);
    const edit = useCallback(
        (entryId, fields) => act(() => api.patch(`${path}/${entryId}`, toBody(fields))),
        [act, path],
    );
    const remove = useCallback((entryId) => act(() => api.delete(`${path}/${entryId}`)), [act, path]);

    return { status, entries, error, reload, add, edit, remove };
};

export default useBodyEntries;
