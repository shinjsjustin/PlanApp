const MANIFEST_URL = '/asset-manifest.json';

export const isNewBuild = (manifest, scriptSrcs) => {
    const main = manifest && manifest.files && manifest.files['main.js'];
    if (!main) return false;
    return !scriptSrcs.some((src) => src.endsWith(main));
};

const loadedScriptSrcs = () =>
    Array.from(document.scripts).map((s) => s.src).filter(Boolean);

export const checkForUpdate = async ({
    fetchImpl = (...args) => window.fetch(...args),
    scriptSrcs = loadedScriptSrcs(),
    reload = () => window.location.reload(),
} = {}) => {
    let manifest;
    try {
        const res = await fetchImpl(MANIFEST_URL, { cache: 'no-store' });
        if (!res.ok) throw new Error(`Manifest request failed with ${res.status}`);
        manifest = await res.json();
    } catch (err) {
        console.error('Update check failed', err);
        return;
    }
    if (isNewBuild(manifest, scriptSrcs)) reload();
};

const updateWorker = async () => {
    const sw = navigator.serviceWorker;
    if (!sw || !sw.getRegistration) return;
    try {
        const registration = await sw.getRegistration();
        if (registration) await registration.update();
    } catch (err) {
        console.error('Service worker update failed', err);
    }
};

export const startUpdateCheck = () => {
    const run = () => {
        updateWorker();
        return checkForUpdate();
    };
    const onVisibility = () => {
        if (document.visibilityState === 'visible') run();
    };
    const onPageShow = (event) => {
        if (event.persisted) run();
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pageshow', onPageShow);
    return () => {
        document.removeEventListener('visibilitychange', onVisibility);
        window.removeEventListener('pageshow', onPageShow);
    };
};
