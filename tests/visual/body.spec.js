'use strict';

const fs = require('fs');
const path = require('path');
const { test, expect } = require('@playwright/test');
const { dataOf } = require('../e2e/helpers');
const { apiUrl, savedToken } = require('./session');

const RENDERS_DIR = path.join('.handoffs', 'renders', 'IDEA-0045', 'P2');
const SIZES = {
    iphone: { kind: 'phone', viewport: { width: 390, height: 844 } },
    'desktop-1440': { kind: 'desktop', viewport: { width: 1440, height: 900 } },
};
const LOGGED_CARD = 'Calf raise';
const PICKED_MUSCLE = 'lower-back';

const shot = (page, state, kind, { fullPage = true } = {}) => {
    fs.mkdirSync(RENDERS_DIR, { recursive: true });
    // CSS scale keeps the file at the viewport size even on a 3x device.
    return page.screenshot({ path: path.join(RENDERS_DIR, `${state}-${kind}.png`), fullPage, scale: 'css' });
};

const openBody = async (page) => {
    await page.goto('/body');
    await page.locator('.body-card').first().waitFor();
    await page.waitForLoadState('networkidle');
};

const cardNamed = (page, name) => page.locator('.body-card').filter({ hasText: name });

// Removes what the logged state added, so every project starts from the same seed.
const unlogCard = async (request, name) => {
    const headers = { Authorization: `Bearer ${savedToken()}` };
    const { cards } = await dataOf(await request.get(`${apiUrl()}/body`, { headers }));
    const card = cards.find((candidate) => candidate.name === name);
    const url = `${apiUrl()}/body/cards/${card.id}/entries`;
    const { entries } = await dataOf(await request.get(url, { headers }));
    for (const { id } of entries) await dataOf(await request.delete(`${url}/${id}`, { headers }));
};

test.describe('body states', () => {
    // These states need the seeded cards and write an entry, so never against a live site.
    test.skip(!!process.env.VISUAL_BASE_URL, 'Body states need the local seed');

    test.beforeEach(async ({ page }, testInfo) => {
        const size = SIZES[testInfo.project.name];
        test.skip(!size, 'Shot on the iphone and desktop projects only');
        await page.setViewportSize(size.viewport);
    });

    test('body page opens from Track and Projects links to it', async ({ page }, testInfo) => {
        const { kind } = SIZES[testInfo.project.name];
        const bodyLink = page.getByRole('main').getByRole('link', { name: 'Body' });

        if (kind === 'desktop') {
            await page.goto('/projects');
            await expect(bodyLink).toBeVisible();
            await page.waitForLoadState('networkidle');
            await shot(page, 'projects', kind);
        }

        await page.goto('/track');
        await expect(bodyLink).toBeVisible();
        await page.waitForLoadState('networkidle');
        await shot(page, 'track', kind);

        await bodyLink.click();
        await page.locator('.body-card').first().waitFor();
        await page.waitForLoadState('networkidle');
        await shot(page, 'body', kind);
    });

    test('body outlines the last card after scrolling to it', async ({ page }, testInfo) => {
        const { kind } = SIZES[testInfo.project.name];
        await openBody(page);

        const last = page.locator('.body-card').last();
        await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
        await last.locator('.body-card-pick').click();
        await expect(page.locator('.body-details h2')).toBeVisible();

        await expect(page.locator('.body-figures')).toBeInViewport({ ratio: 1 });
        await shot(page, 'card', kind, { fullPage: false });
    });

    test('body shows a picked muscle', async ({ page }, testInfo) => {
        const { kind } = SIZES[testInfo.project.name];
        await openBody(page);

        await page.getByRole('combobox', { name: 'Muscle' }).selectOption(PICKED_MUSCLE);
        await expect(page.getByRole('heading', { name: 'Lower back' })).toBeVisible();
        const workedBy = page.locator('.body-details li');
        await expect(workedBy).toHaveCount(3);
        // The details scroll, so a card below the fold is clipped without a trace.
        for (const item of await workedBy.all()) await expect(item).toBeInViewport({ ratio: 1 });
        await shot(page, 'muscle', kind);
    });

    test('body log form is pre-filled', async ({ page }, testInfo) => {
        const { kind } = SIZES[testInfo.project.name];
        await openBody(page);

        await cardNamed(page, 'Row').getByRole('button', { name: 'Log' }).click();
        const dialog = page.getByRole('dialog', { name: 'Log Row' });
        await expect(dialog.getByLabel('Sets')).toHaveValue('3');
        await expect(dialog.getByLabel('Reps')).toHaveValue('10');
        await expect(dialog.getByLabel('Pounds')).toHaveValue('25');
        await shot(page, 'log', kind);
    });

    test.describe('logging', () => {
        test.afterEach(async ({ request }, testInfo) => {
            if (SIZES[testInfo.project.name]) await unlogCard(request, LOGGED_CARD);
        });

        test('body lights up after Calf raise is logged', async ({ page }, testInfo) => {
            const { kind } = SIZES[testInfo.project.name];
            await openBody(page);
            const card = cardNamed(page, LOGGED_CARD);

            await card.getByRole('button', { name: 'Log' }).click();
            const dialog = page.getByRole('dialog', { name: `Log ${LOGGED_CARD}` });
            await dialog.getByLabel('Sets').fill('3');
            await dialog.getByLabel('Reps').fill('20');
            await dialog.getByRole('button', { name: 'Save' }).click();

            await expect(dialog).toBeHidden();
            await expect(card).toContainText('Today');
            await page.evaluate(() => window.scrollTo(0, 0));
            await shot(page, 'logged', kind);
        });
    });
});
