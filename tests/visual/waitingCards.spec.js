'use strict';

const fs = require('fs');
const path = require('path');
const { test, expect } = require('@playwright/test');
const { guardReadOnly, apiUrl } = require('./session');
const { CARD_COUNT, buildWaiting } = require('./fixtures/busyReminders');

const RENDERS_DIR = path.join('.handoffs', 'renders', 'IDEA-0039', 'P4');
const DESKTOP = { width: 1440, height: 900 };
const PHONE = { width: 390, height: 844 };
const MIN_PHONE_FONT_PX = 14;
const MAX_PHONE_CARD_PX = 150;
const TAG_NAME = 'Work';
const SEARCH_TEXT = 'Question 12';

const shot = (page, state, kind) => {
    fs.mkdirSync(RENDERS_DIR, { recursive: true });
    // CSS scale keeps the file at the viewport size even on a 3x device.
    return page.screenshot({ path: path.join(RENDERS_DIR, `${state}-${kind}.png`), scale: 'css' });
};

// Only GET /api/waiting is stubbed; every other call is aborted.
const mockApi = async (page) => {
    const waiting = buildWaiting({ cardCount: CARD_COUNT });
    await page.route((url) => url.href.startsWith(`${apiUrl()}/waiting`), (route) => (
        route.request().method() === 'GET'
            ? route.fulfill({ json: { success: true, data: waiting } })
            : route.abort()
    ));
};

const openPage = async (page, size) => {
    await page.setViewportSize(size);
    await guardReadOnly(page);
    await mockApi(page);
    await page.goto('/reminders');
    await page.getByRole('heading', { name: 'Reminders', level: 1 }).waitFor();
    await page.locator('.waiting-row--card').first().waitFor();
    await page.waitForLoadState('networkidle');
};

const fontSize = (locator) => locator.evaluate((el) => parseFloat(getComputedStyle(el).fontSize));

const shootStates = async (page, kind) => {
    const cards = page.locator('.waiting-row--card');
    await expect(cards).toHaveCount(CARD_COUNT);
    await expect(page.locator('.waiting-row--gate-small').first()).toBeVisible();
    await expect(page.locator('.waiting-owner').first()).toBeVisible();
    await expect(page.getByRole('link', { name: 'Home', exact: true })).toBeVisible();
    await shot(page, 'cards', kind);

    const tagButton = page.locator('.reminders-tags-bar').getByRole('button', { name: new RegExp(`^${TAG_NAME} \\(`) });
    await tagButton.click();
    await expect(tagButton).toHaveAttribute('aria-pressed', 'true');
    expect(await cards.count()).toBeLessThan(CARD_COUNT);
    await expect(cards.filter({ has: page.locator('.reminder-tag-pill', { hasText: TAG_NAME }) })).toHaveCount(await cards.count());
    await shot(page, 'tags', kind);
    await tagButton.click();
    await expect(cards).toHaveCount(CARD_COUNT);

    const search = page.getByLabel('Search');
    await search.fill(SEARCH_TEXT);
    await expect(cards).toHaveCount(1);
    await expect(cards.first()).toContainText(SEARCH_TEXT);
    await shot(page, 'search', kind);
    await search.fill('');
    await expect(cards).toHaveCount(CARD_COUNT);

    await page.getByRole('button', { name: '+ New', exact: true }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByLabel('Title')).toBeVisible();
    await expect(dialog.getByLabel('Date')).toBeVisible();
    await expect(dialog.getByLabel('Time')).toBeVisible();
    await shot(page, 'new', kind);
};

test('phone cards are dense and every state is shot', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'iphone', 'Phone is shot on the iphone project');

    await openPage(page, PHONE);
    const first = page.locator('.waiting-row--card').first();
    expect(await fontSize(first.locator('.waiting-title'))).toBeGreaterThanOrEqual(MIN_PHONE_FONT_PX);
    expect(await fontSize(first.locator('.waiting-meta'))).toBeGreaterThanOrEqual(MIN_PHONE_FONT_PX);
    expect((await first.boundingBox()).height).toBeLessThan(MAX_PHONE_CARD_PX);
    await shootStates(page, 'phone');
});

test('desktop cards show every state', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-1440', 'Desktop is shot on the desktop project');

    await openPage(page, DESKTOP);
    await shootStates(page, 'desktop');
});
