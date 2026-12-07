import { isNewBuild, checkForUpdate, startUpdateCheck } from './updateCheck';

const MANIFEST = { files: { 'main.js': '/static/js/main.abc123.js' } };
const SAME = ['https://app.example/static/js/main.abc123.js'];
const OLD = ['https://app.example/static/js/main.old999.js'];

const okFetch = (body) => jest.fn().mockResolvedValue({ ok: true, json: async () => body });

describe('isNewBuild', () => {
    test('is false when a loaded script matches main.js', () => {
        expect(isNewBuild(MANIFEST, SAME)).toBe(false);
    });
    test('is true when no loaded script matches main.js', () => {
        expect(isNewBuild(MANIFEST, OLD)).toBe(true);
    });
    test('is false when manifest has no main.js', () => {
        expect(isNewBuild({ files: {} }, OLD)).toBe(false);
        expect(isNewBuild({}, OLD)).toBe(false);
    });
});

describe('checkForUpdate', () => {
    let errSpy;
    beforeEach(() => { errSpy = jest.spyOn(console, 'error').mockImplementation(() => {}); });
    afterEach(() => errSpy.mockRestore());

    test('fetches the manifest uncached and reloads on a new build', async () => {
        const fetchImpl = okFetch(MANIFEST);
        const reload = jest.fn();
        await checkForUpdate({ fetchImpl, scriptSrcs: OLD, reload });
        expect(fetchImpl).toHaveBeenCalledWith('/asset-manifest.json', { cache: 'no-store' });
        expect(reload).toHaveBeenCalledTimes(1);
    });
    test('does not reload on the same build', async () => {
        const reload = jest.fn();
        await checkForUpdate({ fetchImpl: okFetch(MANIFEST), scriptSrcs: SAME, reload });
        expect(reload).not.toHaveBeenCalled();
    });
    test('does not reload when main.js is missing', async () => {
        const reload = jest.fn();
        await checkForUpdate({ fetchImpl: okFetch({ files: {} }), scriptSrcs: OLD, reload });
        expect(reload).not.toHaveBeenCalled();
    });
    test('reports a failed fetch and does not reload', async () => {
        const reload = jest.fn();
        const fetchImpl = jest.fn().mockRejectedValue(new Error('offline'));
        await checkForUpdate({ fetchImpl, scriptSrcs: OLD, reload });
        expect(reload).not.toHaveBeenCalled();
        expect(errSpy).toHaveBeenCalled();
    });
    test('reports a non-ok response and does not reload', async () => {
        const reload = jest.fn();
        const fetchImpl = jest.fn().mockResolvedValue({ ok: false, status: 500, json: async () => MANIFEST });
        await checkForUpdate({ fetchImpl, scriptSrcs: OLD, reload });
        expect(reload).not.toHaveBeenCalled();
        expect(errSpy).toHaveBeenCalled();
    });
    test('reports bad JSON and does not reload', async () => {
        const reload = jest.fn();
        const fetchImpl = jest.fn().mockResolvedValue({
            ok: true,
            json: async () => { throw new SyntaxError('bad'); },
        });
        await checkForUpdate({ fetchImpl, scriptSrcs: OLD, reload });
        expect(reload).not.toHaveBeenCalled();
        expect(errSpy).toHaveBeenCalled();
    });
});

describe('startUpdateCheck', () => {
    let fetchSpy;
    let update;
    let visibility;

    const flush = () => new Promise((r) => setTimeout(r, 0));

    beforeEach(() => {
        fetchSpy = jest.fn().mockResolvedValue({ ok: true, json: async () => MANIFEST });
        window.fetch = fetchSpy;
        update = jest.fn().mockResolvedValue();
        Object.defineProperty(global.navigator, 'serviceWorker', {
            configurable: true,
            value: { getRegistration: jest.fn().mockResolvedValue({ update }) },
        });
        visibility = 'hidden';
        Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => visibility });
    });
    afterEach(() => { delete global.navigator.serviceWorker; });

    test('checks and updates the worker when the page becomes visible', async () => {
        const stop = startUpdateCheck();
        visibility = 'visible';
        document.dispatchEvent(new Event('visibilitychange'));
        await flush();
        expect(fetchSpy).toHaveBeenCalledTimes(1);
        expect(update).toHaveBeenCalledTimes(1);
        stop();
    });
    test('does nothing when the page becomes hidden', async () => {
        const stop = startUpdateCheck();
        document.dispatchEvent(new Event('visibilitychange'));
        await flush();
        expect(fetchSpy).not.toHaveBeenCalled();
        expect(update).not.toHaveBeenCalled();
        stop();
    });
    test('checks on a persisted pageshow only', async () => {
        const stop = startUpdateCheck();
        window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: false }));
        await flush();
        expect(fetchSpy).not.toHaveBeenCalled();
        window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: true }));
        await flush();
        expect(fetchSpy).toHaveBeenCalledTimes(1);
        expect(update).toHaveBeenCalledTimes(1);
        stop();
    });
    test('still checks when no service worker is available', async () => {
        delete global.navigator.serviceWorker;
        const stop = startUpdateCheck();
        visibility = 'visible';
        document.dispatchEvent(new Event('visibilitychange'));
        await flush();
        expect(fetchSpy).toHaveBeenCalledTimes(1);
        stop();
    });
});
