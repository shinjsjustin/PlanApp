'use strict';

const fs = require('fs');
const path = require('path');
const { test, expect } = require('@playwright/test');
const { guardReadOnly, apiUrl } = require('./session');
const { buildReminders, buildWaiting } = require('./fixtures/busyReminders');

const RENDERS_DIR = path.join('.handoffs', 'renders', 'IDEA-0038', 'P4');
const DESKTOP = { width: 1440, height: 900 };
const PHONE = { width: 390, height: 844 };
const TOAST_GONE_MS = 5000;
const MS_PER_MINUTE = 60 * 1000;
const LONG_TITLE = 'Call the insurance company about the windscreen claim and ask them to send the paperwork again';

const shotPath = (name) => {
    fs.mkdirSync(RENDERS_DIR, { recursive: true });
    return path.join(RENDERS_DIR, `${name}.png`);
};

// CSS scale keeps the file at the viewport size even on a 3x device.
const shot = (page, name) => page.screenshot({ path: shotPath(name), scale: 'css' });

// One line waits in the tray, so its strip sits above the tab bar.
const lineTray = () => ({
    lines: [{ id: 'line-1', kind: 'done', title: 'Question 1 needs your answer', replyText: null }],
    autoSendAt: new Date(Date.now() + 10 * MS_PER_MINUTE).toISOString(),
    lastBatch: null,
});

// The first reminder gets a long title; repeat is given its real empty shape
// so the edit form can open on it.
const sheetReminders = () => buildReminders().map((item, index) => ({
    ...item,
    title: index === 0 ? LONG_TITLE : item.title,
    repeat: { rule: 'none', every: null, weekdays: [] },
}));

const mockApi = async (page) => {
    const waiting = buildWaiting({ cardCount: 4, tray: lineTray() });
    const reminders = sheetReminders();
    const isEndpoint = (name) => (url) => url.href.startsWith(`${apiUrl()}/${name}`);
    const fulfil = (route, data) => route.fulfill({ json: { success: true, data } });

    await page.route(isEndpoint('waiting'), (route) => (
        route.request().method() === 'GET' ? fulfil(route, waiting) : route.abort()
    ));
    await page.route(isEndpoint('reminders'), (route) => {
        const request = route.request();
        const { pathname, searchParams } = new URL(request.url());
        if (request.method() === 'POST' && /\/reminders\/\d+\/(done|dismiss)$/.test(pathname)) {
            return fulfil(route, {});
        }
        if (request.method() !== 'GET') return route.abort();
        if (/\/reminders\/tags$/.test(pathname)) return fulfil(route, { tags: [] });
        return fulfil(route, { reminders: searchParams.get('status') === 'open' ? reminders : [] });
    });
};

const openPage = async (page, size) => {
    await page.setViewportSize(size);
    await guardReadOnly(page);
    await mockApi(page);
    await page.goto('/reminders');
    await page.getByRole('heading', { name: 'Reminders', level: 1 }).waitFor();
    await page.locator('.reminder-card').first().waitFor();
    await page.waitForLoadState('networkidle');
};

const settle = (page) => page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));

// Bring the lane cards to the top of the screen.
const scrollToCards = async (page) => {
    await page.locator('.reminder-card').first().evaluate((el) => {
        window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 80);
    });
    await settle(page);
};

test.describe('phone reminder cards, sheet and toast', () => {
    test('dark cards, sheet, + Tag and toast on the phone', async ({ page }, testInfo) => {
        test.skip(testInfo.project.name !== 'iphone', 'The sheet and toast only show on the phone');

        await openPage(page, PHONE);
        await scrollToCards(page);

        const firstCard = page.locator('.reminder-card').first();
        await expect(firstCard.locator('.reminder-card-title')).toContainText(LONG_TITLE);
        const doneBackground = await firstCard.getByRole('button', { name: 'Done', exact: true })
            .evaluate((el) => getComputedStyle(el).backgroundColor);
        expect(doneBackground).not.toBe('rgba(0, 0, 0, 0)');
        expect(doneBackground).not.toBe('transparent');
        await shot(page, 'cards-phone');

        await firstCard.locator('.reminder-card-body').click();
        const sheet = page.getByRole('complementary', { name: LONG_TITLE });
        await expect(sheet).toBeVisible();
        await expect(sheet.getByRole('button', { name: 'Done', exact: true })).toBeVisible();
        await expect(sheet.getByRole('button', { name: 'Dismiss', exact: true })).toBeVisible();
        await sheet.getByRole('button', { name: 'Later', exact: true }).click();
        for (const name of ['Tomorrow', 'Next week', 'Pick a date']) {
            await expect(sheet.getByRole('button', { name, exact: true })).toBeVisible();
        }
        await shot(page, 'sheet-phone');

        await sheet.getByRole('button', { name: '+ Tag', exact: true }).click();
        await expect(sheet.getByRole('button', { name: 'Create tag', exact: true })).toBeVisible();
        await expect(sheet.getByRole('button', { name: 'Work', exact: true })).toBeVisible();
        await shot(page, 'tags-phone');

        await sheet.getByRole('button', { name: 'Close', exact: true }).click();
        await expect(sheet).toHaveCount(0);

        await scrollToCards(page);
        await page.locator('.reminder-card').nth(1).getByRole('button', { name: 'Done', exact: true }).click();
        const toast = page.getByRole('status').filter({ hasText: 'Marked done' });
        await expect(toast).toBeVisible();
        await settle(page);

        // The toast floats just above the tray strip, which sits on the tab bar.
        const toastBox = await toast.boundingBox();
        const trayTop = await page.locator('.tray-bar').evaluate((el) => el.getBoundingClientRect().top);
        const tabTop = await page.locator('.tab-bar').evaluate((el) => el.getBoundingClientRect().top);
        expect(toastBox.y + toastBox.height).toBeLessThanOrEqual(trayTop);
        expect(toastBox.y + toastBox.height).toBeLessThanOrEqual(tabTop);
        // Close to the strip, not floating over the cards mid-screen.
        expect(trayTop - (toastBox.y + toastBox.height)).toBeLessThanOrEqual(48);
        await shot(page, 'toast-phone');

        await expect(toast).toHaveCount(0, { timeout: TOAST_GONE_MS });
    });

    test('desktop cards, edit form, + Tag list and no toast', async ({ page }, testInfo) => {
        test.skip(testInfo.project.name !== 'desktop-1440', 'Desktop is shot on the desktop project');

        await openPage(page, DESKTOP);
        await shot(page, 'cards-desktop');

        const cards = page.locator('.reminder-card');
        await cards.first().locator('.reminder-card-body').click();
        await expect(page.getByRole('dialog')).toBeVisible();
        await expect(page.locator('.item-panel')).toHaveCount(0);
        await shot(page, 'sheet-desktop');
        await page.keyboard.press('Escape');
        await expect(page.getByRole('dialog')).toHaveCount(0);

        await cards.first().getByRole('button', { name: '+ Tag', exact: true }).click();
        await expect(page.getByRole('button', { name: 'Create tag', exact: true })).toBeVisible();
        await expect(page.getByRole('button', { name: 'Work', exact: true })).toBeVisible();
        // The picker opens under the card, below the fold; bring all of it on screen.
        await page.locator('.reminder-tag-picker').evaluate((el) => el.scrollIntoView({ block: 'center' }));
        await settle(page);
        await expect(page.getByRole('button', { name: 'Create tag', exact: true })).toBeInViewport();
        await expect(page.getByRole('button', { name: 'Work', exact: true })).toBeInViewport();
        await shot(page, 'tags-desktop');
        await page.getByRole('button', { name: 'Cancel', exact: true }).click();

        const posted = page.waitForRequest((request) => request.method() === 'POST' && /\/reminders\/\d+\/done$/.test(request.url()));
        await cards.nth(1).getByRole('button', { name: 'Done', exact: true }).click();
        await posted;
        await settle(page);
        await expect(page.getByRole('status')).toHaveCount(0);
        await shot(page, 'toast-desktop');
    });
});
