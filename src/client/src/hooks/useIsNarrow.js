import { useEffect, useState } from 'react';

// jsdom has no window.matchMedia, so the hook reports false there and every
// existing test stays on the desktop path.
export const NARROW_QUERY = '(max-width: 699px)';

const hasMatchMedia = () => typeof window.matchMedia === 'function';

export default function useIsNarrow() {
    const [isNarrow, setIsNarrow] = useState(
        () => hasMatchMedia() && window.matchMedia(NARROW_QUERY).matches
    );

    useEffect(() => {
        if (!hasMatchMedia()) return undefined;
        const mql = window.matchMedia(NARROW_QUERY);
        const onChange = (event) => setIsNarrow(event.matches);
        mql.addEventListener('change', onChange);
        return () => mql.removeEventListener('change', onChange);
    }, []);

    return isNarrow;
}
