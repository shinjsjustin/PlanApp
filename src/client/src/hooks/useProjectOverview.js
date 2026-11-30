import { useCallback, useEffect, useRef, useState } from 'react';

import { api } from '../lib/api';

// State behind a project's Overview tab. Every write refetches, so the page
// always shows what the server holds. A failed write keeps the old data and
// only sets `error`; `status` describes the load alone.

const GENERIC_FAILURE = 'Something went wrong. Please try again.';

const useProjectOverview = (projectId) => {
    const base = `/projects/${projectId}`;
    const [status, setStatus] = useState('loading');
    const [data, setData] = useState(null);
    const [error, setError] = useState(null);
    const isMounted = useRef(true);

    useEffect(() => {
        isMounted.current = true;
        return () => {
            isMounted.current = false;
        };
    }, []);

    const reload = useCallback(async () => {
        try {
            const next = await api.get(`${base}/overview`);
            if (!isMounted.current) return;
            setData(next);
            setError(null);
            setStatus('ready');
        } catch (err) {
            if (!isMounted.current) return;
            setError(err?.message || GENERIC_FAILURE);
            setStatus('error');
        }
    }, [base]);

    useEffect(() => {
        reload();
    }, [reload]);

    const write = useCallback(
        async (send) => {
            try {
                await send();
            } catch (err) {
                if (isMounted.current) setError(err?.message || GENERIC_FAILURE);
                return;
            }
            await reload();
        },
        [reload]
    );

    const setPurpose = useCallback((purpose) => write(() => api.put(`${base}/purpose`, { purpose })), [write, base]);
    const addBlocker = useCallback(({ title, detail }) => write(() => api.post(`${base}/blockers`, { title, detail })), [write, base]);
    const editBlocker = useCallback(
        (id, { title, detail }) => write(() => api.patch(`${base}/blockers/${id}`, { title, detail })),
        [write, base]
    );
    const clearBlocker = useCallback((id) => write(() => api.post(`${base}/blockers/${id}/clear`)), [write, base]);

    return { status, data, error, setPurpose, addBlocker, editBlocker, clearBlocker, reload };
};

export default useProjectOverview;
