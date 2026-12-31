import { loginPath, safeNext } from './returnPath';

// jsdom serves the tests from http://localhost.
const nextQuery = (next) => `?next=${encodeURIComponent(next)}`;

describe('loginPath', () => {
    test('carries the pathname, query and hash of the page', () => {
        const path = loginPath({ pathname: '/projects/7', search: '?tab=thoughts', hash: '#top' });

        expect(path).toBe('/login?next=%2Fprojects%2F7%3Ftab%3Dthoughts%23top');
    });

    test.each([
        ['the landing page', { pathname: '/', search: '', hash: '' }],
        ['no pathname', {}],
        ['login', { pathname: '/login', search: '?next=%2Ftrack', hash: '' }],
        ['register', { pathname: '/register', search: '', hash: '' }],
        ['post-register', { pathname: '/post-register', search: '', hash: '' }],
        ['access-denied', { pathname: '/access-denied', search: '', hash: '' }],
    ])('is plain /login for %s', (_label, location) => {
        expect(loginPath(location)).toBe('/login');
    });
});

describe('safeNext', () => {
    test('a path with query and hash survives the trip to login and back', () => {
        const location = { pathname: '/waiting', search: '?card=7&q=a%20b%26c', hash: '#note-2' };

        const login = loginPath(location);

        expect(safeNext(login.slice(login.indexOf('?')))).toBe(
            '/waiting?card=7&q=a%20b%26c#note-2'
        );
    });

    test.each([
        ['a protocol-relative link', '//evil.test'],
        ['a backslash link', '/\\evil.test'],
        ['a tab hiding a second slash', '/\t/evil.test'],
        ['a dot segment leaving a double slash', '/.//evil.test'],
        ['an unparseable host', '/\\['],
        ['an https link', 'https://evil.test/projects'],
        ['a javascript link', 'javascript:alert(1)'],
        ['a relative path', 'track'],
        ['login', '/login'],
        ['login with a query', '/login?next=%2Ftrack'],
        ['register', '/register'],
        ['post-register', '/post-register'],
        ['access-denied', '/access-denied'],
        ['login in another case with a trailing slash', '/Login/'],
        ['an empty value', ''],
    ])('gives /projects for %s', (_label, next) => {
        expect(safeNext(nextQuery(next))).toBe('/projects');
    });

    test('gives /projects when there is no next', () => {
        expect(safeNext('')).toBe('/projects');
    });
});
