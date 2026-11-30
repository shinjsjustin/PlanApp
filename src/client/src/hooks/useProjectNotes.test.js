import { renderHook, act, waitFor } from '@testing-library/react';

import useProjectNotes from './useProjectNotes';
import { api } from '../lib/api';

jest.mock('../lib/api');

const PATH = '/projects/7/notes';
const NOTES = [{ id: 2, text: 'two' }, { id: 1, text: 'one' }];
const AFTER = [{ id: 3, text: 'three' }, ...NOTES];

const mountReady = async () => {
    api.get.mockResolvedValue(NOTES);
    const hook = renderHook(() => useProjectNotes(7));
    await waitFor(() => expect(hook.result.current.status).toBe('ready'));
    return hook;
};

beforeEach(() => {
    jest.resetAllMocks();
});

describe('useProjectNotes', () => {
    it('loads: loading, then ready with the notes list', async () => {
        api.get.mockResolvedValue(NOTES);
        const { result } = renderHook(() => useProjectNotes(7));

        expect(result.current.status).toBe('loading');
        await waitFor(() => expect(result.current.status).toBe('ready'));
        expect(api.get).toHaveBeenCalledWith(PATH);
        expect(result.current.notes).toEqual(NOTES);
    });

    it('sets status error with the message when the load fails', async () => {
        api.get.mockRejectedValue(new Error('down'));
        const { result } = renderHook(() => useProjectNotes(7));

        await waitFor(() => expect(result.current.status).toBe('error'));
        expect(result.current.error).toBe('down');
    });

    it('createNote posts { text }, returns the note and refetches', async () => {
        const hook = await mountReady();
        api.post.mockResolvedValue({ id: 3, text: 'three' });
        api.get.mockResolvedValue(AFTER);

        let created;
        await act(async () => {
            created = await hook.result.current.createNote('three');
        });

        expect(api.post).toHaveBeenCalledWith(PATH, { text: 'three' });
        expect(created).toEqual({ id: 3, text: 'three' });
        expect(hook.result.current.notes).toEqual(AFTER);
    });

    it('updateNote patches { text } and refetches', async () => {
        const hook = await mountReady();
        api.patch.mockResolvedValue({});
        api.get.mockResolvedValue(AFTER);

        await act(() => hook.result.current.updateNote(2, 'edited'));

        expect(api.patch).toHaveBeenCalledWith(`${PATH}/2`, { text: 'edited' });
        expect(hook.result.current.notes).toEqual(AFTER);
    });

    it('deleteNote deletes by id and refetches', async () => {
        const hook = await mountReady();
        api.delete.mockResolvedValue({ id: 2 });
        api.get.mockResolvedValue([NOTES[1]]);

        await act(() => hook.result.current.deleteNote(2));

        expect(api.delete).toHaveBeenCalledWith(`${PATH}/2`);
        expect(hook.result.current.notes).toEqual([NOTES[1]]);
    });

    it('a failed write keeps the old notes, stays ready and sets the error', async () => {
        const hook = await mountReady();
        api.post.mockRejectedValue(new Error('empty'));

        let created;
        await act(async () => {
            created = await hook.result.current.createNote('');
        });

        expect(created).toBeUndefined();
        expect(hook.result.current.notes).toEqual(NOTES);
        expect(hook.result.current.status).toBe('ready');
        expect(hook.result.current.error).toBe('empty');
        expect(api.get).toHaveBeenCalledTimes(1);
    });

    it('a later successful write clears the error', async () => {
        const hook = await mountReady();
        api.delete.mockRejectedValueOnce(new Error('gone'));
        api.delete.mockResolvedValueOnce({});
        await act(() => hook.result.current.deleteNote(2));

        await act(() => hook.result.current.deleteNote(2));

        expect(hook.result.current.error).toBeNull();
    });
});
