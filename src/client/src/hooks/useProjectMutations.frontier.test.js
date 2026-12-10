import { act } from '@testing-library/react';

import { ApiError, api } from '../lib/api';
import { renderMutations } from '../testUtils/mutationsHarness';

jest.mock('../lib/api', () => {
    const actual = jest.requireActual('../lib/api');

    return {
        ...actual,
        api: { get: jest.fn(), post: jest.fn(), patch: jest.fn(), put: jest.fn(), delete: jest.fn() },
    };
});

beforeEach(() => {
    jest.clearAllMocks();
});

describe('linkTodoToFrontier', () => {
    test('sends PUT with exactly {position} and shows the link at once', async () => {
        const { result, stateOf } = await renderMutations();
        api.put.mockResolvedValue({ id: 1001, frontierPosition: 0 });

        await act(async () => {
            await result.current.linkTodoToFrontier(1001, 0);
        });

        expect(api.put).toHaveBeenCalledWith('/todos/1001/frontier', { position: 0 });
        expect(stateOf().todos[1001].frontierPosition).toBe(0);
    });

    test('rolls back and raises actionError when the PUT fails', async () => {
        const { result, stateOf } = await renderMutations();
        api.put.mockRejectedValue(new ApiError('Link failed', 500));

        await act(async () => {
            await result.current.linkTodoToFrontier(1001, 0);
        });

        expect(stateOf().todos[1001].frontierPosition).toBeUndefined();
        expect(stateOf().actionError).toBe('Link failed');
    });
});

describe('unlinkTodoFromFrontier', () => {
    const linked = async () => {
        const rendered = await renderMutations();
        api.put.mockResolvedValue({ id: 1001, frontierPosition: 0 });
        await act(async () => {
            await rendered.result.current.linkTodoToFrontier(1001, 0);
        });
        api.put.mockClear();
        return rendered;
    };

    test('sends DELETE to the frontier path and clears the link', async () => {
        const { result, stateOf } = await linked();
        api.delete.mockResolvedValue({ id: 1001, frontierPosition: null });

        await act(async () => {
            await result.current.unlinkTodoFromFrontier(1001);
        });

        // api.delete takes only a path, so nothing else goes on the wire.
        expect(api.delete.mock.calls[0][0]).toBe('/todos/1001/frontier');
        expect(stateOf().todos[1001].frontierPosition).toBeNull();
    });

    test('rolls back when the DELETE fails', async () => {
        const { result, stateOf } = await linked();
        api.delete.mockRejectedValue(new ApiError('Unlink failed', 500));

        await act(async () => {
            await result.current.unlinkTodoFromFrontier(1001);
        });

        expect(stateOf().todos[1001].frontierPosition).toBe(0);
        expect(stateOf().actionError).toBe('Unlink failed');
    });
});
