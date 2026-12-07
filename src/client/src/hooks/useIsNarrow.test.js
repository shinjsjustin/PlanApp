import { renderHook, act } from '@testing-library/react';
import useIsNarrow, { NARROW_QUERY } from './useIsNarrow';

const originalMatchMedia = window.matchMedia;

afterEach(() => {
    window.matchMedia = originalMatchMedia;
});

const stubMatchMedia = (matches) => {
    const mql = {
        matches,
        addEventListener: jest.fn(),
        removeEventListener: jest.fn(),
    };
    window.matchMedia = jest.fn(() => mql);
    return mql;
};

const fire = (mql, matches) => {
    mql.matches = matches;
    const handler = mql.addEventListener.mock.calls[0][1];
    act(() => handler({ matches }));
};

test('exports the under-700px narrow query', () => {
    expect(NARROW_QUERY).toBe('(max-width: 699px)');
});

test('returns false when matchMedia is undefined', () => {
    window.matchMedia = undefined;
    const { result } = renderHook(() => useIsNarrow());
    expect(result.current).toBe(false);
});

test('returns the matches value of the stubbed query', () => {
    const mql = stubMatchMedia(true);
    const { result } = renderHook(() => useIsNarrow());
    expect(window.matchMedia).toHaveBeenCalledWith('(max-width: 699px)');
    expect(result.current).toBe(true);
    expect(mql.addEventListener).toHaveBeenCalledWith('change', expect.any(Function));
});

test('re-renders when the change listener fires', () => {
    const mql = stubMatchMedia(false);
    const { result } = renderHook(() => useIsNarrow());
    expect(result.current).toBe(false);
    fire(mql, true);
    expect(result.current).toBe(true);
    fire(mql, false);
    expect(result.current).toBe(false);
});

test('removes the same listener on unmount', () => {
    const mql = stubMatchMedia(false);
    const { unmount } = renderHook(() => useIsNarrow());
    const handler = mql.addEventListener.mock.calls[0][1];
    unmount();
    expect(mql.removeEventListener).toHaveBeenCalledWith('change', handler);
});
