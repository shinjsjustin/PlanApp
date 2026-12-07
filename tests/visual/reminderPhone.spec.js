'use strict';

const fs = require('fs');
const path = require('path');
const { test, expect } = require('@playwright/test');
const { guardReadOnly, apiUrl } = require('./session');
const { CARD_COUNT, SENT_TRAY, buildReminders, buildWaiting } = require('./fixtures/busyReminders');

const RENDERS_DIR = path.join('.handoffs', 'renders', 'IDEA-0038', 'P1');
const DESKTOP = { width: 1440, height: 900 };
const PHONE = { width: 390, height: 844 };
const PINNED_CARDS = CARD_COUNT + 1;
const MIN_FIELD_FONT_PX = 16;
const PINNED_SLACK_PX = 1;

const shot = async (page, name) => {
    fs.mkdirSync(RENDERS_DIR, { recursive: true });
    await page.screenshot({ path: path.join(RENDERS_DIR, `${name}.png`) });
};

// Fixed data: 37 cards and a tray Bourne has received, so the strip shows.
const mockPinnedApi = async (page) => {
    const waiting = buildWaiting({ cardCount: PINNED_CARDS, tray: SENT_TRAY });
    const reminders = buildReminders();
    const isEndpoint = (name) => (url) => url.href.startsWith(`${apiUrl()}/${name}`);
    const fulfil = (route, data) => route.fulfill({ json: { success: true, data } });

    await page.route(isEndpoint('waiting'), (route) => (
        route.request().method() === 'GET' ? fulfil(route, waiting) : route.abort()
    ));
    await page.route(isEndpoint('reminders'), (route) => {
        if (route.request().method() !== 'GET') return route.abort();
        const status = new URL(route.request().url()).searchParams.get('status');
        return fulfil(route, { reminders: status === 'open' ? reminders : [] });
    });
};

const openPinned = async (page, size) => {
    await page.setViewportSize(size);
    await guardReadOnly(page);
    await mockPinnedApi(page);
    await page.goto('/reminders');
    await page.getByRole('heading', { name: 'Reminders', level: 1 }).waitFor();
    await page.locator('.reminder-card').first().waitFor();
    await page.waitForLoadState('networkidle');
};

const scrollTo = async (page, fraction) => {
    await page.evaluate((f) => {
        const max = document.documentElement.scrollHeight - window.innerHeight;
        window.scrollTo(0, Math.round(max * f));
    }, fraction);
    // Let scroll and layout settle before measuring.
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
};

const expectBarsPinned = async (page) => {
    const tabBar = await page.locator('.tab-bar').boundingBox();
    const trayBar = await page.locator('.tray-bar').boundingBox();
    const viewport = page.viewportSize();

    expect(Math.abs(tabBar.y + tabBar.height - viewport.height)).toBeLessThanOrEqual(PINNED_SLACK_PX);
    expect(Math.abs(trayBar.y + trayBar.height - tabBar.y)).toBeLessThanOrEqual(PINNED_SLACK_PX);
    await expect(page.locator('.tray-bar')).toHaveText('Bourne got it');
    return trayBar;
};

// At the end of the page the last card must clear the strip above the nav.
const expectLastCardClear = async (page, trayBar) => {
    const card = await page.locator('.reminder-card').last().boundingBox();
    expect(card.y + card.height).toBeLessThanOrEqual(trayBar.y);
};

const smallFields = (page) => page.evaluate((min) => {
    const visible = (el) => {
        const box = el.getBoundingClientRect();
        return box.width > 0 && box.height > 0 && getComputedStyle(el).visibility !== 'hidden';
    };
    return Array.from(document.querySelectorAll('input, select, textarea'))
        .filter(visible)
        .map((el) => ({ field: el.name || el.id || el.className || el.tagName, size: parseFloat(getComputedStyle(el).fontSize) }))
        .filter((item) => item.size < min);
}, MIN_FIELD_FONT_PX);

test.describe('pinned bars and phone fields', () => {
    test('phone keeps the nav and strip pinned and fields at 16px', async ({ page }, testInfo) => {
        test.skip(testInfo.project.name !== 'iphone', 'The tab bar only shows on the phone');

        await openPinned(page, PHONE);
        await page.getByRole('button', { name: `Show ${PINNED_CARDS - 2} more`, exact: true }).click();

        await scrollTo(page, 0.5);
        await expectBarsPinned(page);
        await shot(page, 'pinned-phone-mid');

        await scrollTo(page, 1);
        const trayBar = await expectBarsPinned(page);
        await expectLastCardClear(page, trayBar);
        await shot(page, 'pinned-phone-bottom');

        await scrollTo(page, 0);
        await page.getByRole('button', { name: '+ New', exact: true }).click();
        await page.getByRole('dialog').waitFor();
        await page.waitForLoadState('networkidle');
        expect(await smallFields(page)).toEqual([]);
        await shot(page, 'form-phone');
    });

    test('desktop has no tab bar', async ({ page }, testInfo) => {
        test.skip(testInfo.project.name !== 'desktop-1440', 'Desktop is shot on the desktop project');

        await openPinned(page, DESKTOP);
        await expect(page.locator('.tab-bar')).toHaveCount(0);
        await shot(page, 'pinned-desktop');
    });
});
