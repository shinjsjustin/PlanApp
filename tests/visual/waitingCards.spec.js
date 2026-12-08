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
const cssPx = (locator, prop) => locator.evaluate((el, name) => parseFloat(getComputedStyle(el)[name]), prop);

// Token values from index.css: --space-sm, --font-md, --font-base, --font-sm.
const SPACE_SM_PX = 8;
const FONT_MD_PX = 16;
const FONT_BASE_PX = 14;
const FONT_SM_PX = 12;

// WCAG relative luminance contrast between two computed rgb() colours.
const contrastOf = (fg, bg) => {
    const lum = (rgb) => {
        const [r, g, b] = rgb.match(/\d+(\.\d+)?/g).slice(0, 3).map(Number).map((c) => {
            const v = c / 255;
            return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const [hi, lo] = [lum(fg), lum(bg)].sort((a, b) => b - a);
    return (hi + 0.05) / (lo + 0.05);
};
const MIN_CONTRAST = 4.5;

// The heading shows in full, nothing overlaps it, and the Search label reads on the page.
const checkHeader = async (page) => {
    const heading = page.getByRole('heading', { name: 'Reminders', level: 1 });
    const fits = await heading.evaluate((el) => el.scrollWidth <= el.clientWidth);
    expect(fits).toBe(true);
    const h = await heading.boundingBox();
    const s = await page.getByLabel('Search').boundingBox();
    const overlaps = s.x < h.x + h.width && h.x < s.x + s.width && s.y < h.y + h.height && h.y < s.y + s.height;
    expect(overlaps).toBe(false);
    const label = page.locator('.places-header label', { hasText: 'Search' });
    const colours = await label.evaluate((el) => {
        let bgEl = el;
        let bg = getComputedStyle(bgEl).backgroundColor;
        while (bgEl && (bg === 'rgba(0, 0, 0, 0)' || bg === 'transparent')) {
            bgEl = bgEl.parentElement;
            bg = bgEl ? getComputedStyle(bgEl).backgroundColor : 'rgb(0, 0, 0)';
        }
        return { fg: getComputedStyle(el).color, bg };
    });
    expect(contrastOf(colours.fg, colours.bg)).toBeGreaterThanOrEqual(MIN_CONTRAST);
};

const shootStates = async (page, kind) => {
    const cards = page.locator('.waiting-row--card');
    await expect(cards).toHaveCount(CARD_COUNT);
    await expect(page.locator('.waiting-row--gate-small').first()).toBeVisible();
    await expect(page.locator('.waiting-owner').first()).toBeVisible();
    await expect(page.getByRole('link', { name: 'Home', exact: true })).toBeVisible();
    await checkHeader(page);
    expect(await cssPx(page.locator('.waiting-row--gate-small').first(), 'paddingTop')).toBe(SPACE_SM_PX);
    expect(await fontSize(page.locator('.waiting-owner').first())).toBe(FONT_SM_PX);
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
    expect(await cssPx(first, 'paddingTop')).toBe(SPACE_SM_PX);
    expect(await fontSize(first.locator('.waiting-title'))).toBe(FONT_MD_PX);
    expect(await fontSize(first.locator('.waiting-meta'))).toBe(FONT_BASE_PX);
    await shootStates(page, 'phone');
});

test('desktop cards show every state', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-1440', 'Desktop is shot on the desktop project');

    await openPage(page, DESKTOP);
    await shootStates(page, 'desktop');
});
