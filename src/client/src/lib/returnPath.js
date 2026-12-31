// Where to send someone to log in, and where to put them back afterwards.

const DEFAULT_PATH = '/projects';
const NEXT_PARAM = 'next';
const AUTH_PAGES = ['/login', '/register', '/post-register', '/access-denied'];

// The router matches paths in any case and with a trailing slash.
const isAuthPage = (pathname) =>
    AUTH_PAGES.includes(pathname.toLowerCase().replace(/\/+$/, ''));

export const loginPath = ({ pathname, search = '', hash = '' }) => {
    if (!pathname || pathname === '/' || isAuthPage(pathname)) return '/login';

    return `/login?${NEXT_PARAM}=${encodeURIComponent(`${pathname}${search}${hash}`)}`;
};

/** `next` comes from the address bar, so anyone can write it: never leave the app. */
export const safeNext = (search) => {
    const next = new URLSearchParams(search).get(NEXT_PARAM);
    if (!next?.startsWith('/')) return DEFAULT_PATH;

    let url;
    try {
        url = new URL(next, window.location.origin);
    } catch {
        return DEFAULT_PATH;
    }

    // Dot segments can leave a same-origin pathname that starts "//", which
    // navigation would then read as another host.
    const isUnsafe =
        url.origin !== window.location.origin ||
        url.pathname.startsWith('//') ||
        isAuthPage(url.pathname);

    return isUnsafe ? DEFAULT_PATH : `${url.pathname}${url.search}${url.hash}`;
};
