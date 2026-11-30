import { useCallback, useEffect, useRef, useState } from 'react';

import { api } from '../lib/api';

// State behind a project's Notes tab. Every write refetches the list. A failed
// write keeps the old notes and only sets `error`; `status` describes the load.

const GENERIC_FAILURE = 'Something went wrong. Please try again.';

const useProjectNotes = (projectId) => {
    const path = `/projects/${projectId}/notes`;
    const [status, setStatus] = useState('loading');
    const [notes, setNotes] = useState([]);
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
            const next = await api.get(path);
            if (!isMounted.current) return;
            setNotes(next);
            setError(null);
            setStatus('ready');
        } catch (err) {
            if (!isMounted.current) return;
            setError(err?.message || GENERIC_FAILURE);
            setStatus('error');
        }
    }, [path]);

    useEffect(() => {
        reload();
    }, [reload]);

    // Returns the write's result, or undefined when it failed.
    const write = useCallback(
        async (send) => {
            let result;
            try {
                result = await send();
            } catch (err) {
                if (isMounted.current) setError(err?.message || GENERIC_FAILURE);
                return undefined;
            }
            await reload();
            return result;
        },
        [reload]
    );

    const createNote = useCallback((text) => write(() => api.post(path, { text })), [write, path]);
    const updateNote = useCallback((id, text) => write(() => api.patch(`${path}/${id}`, { text })), [write, path]);
    const deleteNote = useCallback((id) => write(() => api.delete(`${path}/${id}`)), [write, path]);

    return { status, notes, error, createNote, updateNote, deleteNote, reload };
};

export default useProjectNotes;
