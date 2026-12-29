'use strict';

// Helpers shared by the two body specs.

const fs = require('fs');
const path = require('path');
const { dataOf } = require('../e2e/helpers');
const { apiUrl, savedToken } = require('./session');

const SIZES = {
    iphone: { kind: 'phone', viewport: { width: 390, height: 844 } },
    'desktop-1440': { kind: 'desktop', viewport: { width: 1440, height: 900 } },
};

const shotsInto = (dir) => (page, state, kind, { fullPage = true } = {}) => {
    fs.mkdirSync(dir, { recursive: true });
    // CSS scale keeps the file at the viewport size even on a 3x device.
    return page.screenshot({ path: path.join(dir, `${state}-${kind}.png`), fullPage, scale: 'css' });
};

const openBody = async (page) => {
    await page.goto('/body');
    await page.locator('.body-card').first().waitFor();
    await page.waitForLoadState('networkidle');
};

const cardNamed = (page, name) => page.locator('.body-card').filter({ hasText: name });

// The page sends its zone with every call, so the specs' own calls must count days the same way.
const authHeaders = () => ({
    Authorization: `Bearer ${savedToken()}`,
    'X-Time-Zone': Intl.DateTimeFormat().resolvedOptions().timeZone,
});

const bodyOverview = async (request) =>
    dataOf(await request.get(`${apiUrl()}/body`, { headers: authHeaders() }));

// Removes what a logged state added, so every project starts from the same seed.
const unlogCard = async (request, name) => {
    const headers = authHeaders();
    const { cards } = await bodyOverview(request);
    const card = cards.find((candidate) => candidate.name === name);
    const url = `${apiUrl()}/body/cards/${card.id}/entries`;
    const { entries } = await dataOf(await request.get(url, { headers }));
    for (const { id } of entries) await dataOf(await request.delete(`${url}/${id}`, { headers }));
};

module.exports = { SIZES, shotsInto, openBody, cardNamed, authHeaders, bodyOverview, unlogCard };
