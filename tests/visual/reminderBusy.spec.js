'use strict';

const fs = require('fs');
const path = require('path');
const { test, expect } = require('@playwright/test');
const { guardReadOnly, apiUrl } = require('./session');
const { CARD_COUNT, buildReminders, buildWaiting } = require('./fixtures/busyReminders');

const SCREENSHOT_DIR = 'visual-screenshots';
const RENDERS_DIR = path.join('.handoffs', 'renders', 'IDEA-0037', 'P1');
const DESKTOP = { width: 1440, height: 900 };
const TABLET = { width: 820, height: 1180 };
const PHONE = { width: 390, height: 844 };
const MIN_BUTTON_FONT_PX = 16;
const MAX_LANE_SCREENS = 2;
const SHOWN_CARDS = 8;
const PHONE_CARDS = 2;
const SAME_TOP_PX = 1;

const shot = async (page, name) => {
    fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
    fs.mkdirSync(RENDERS_DIR, { recursive: true });
    const file = path.join(SCREENSHOT_DIR, `${name}.png`);
    await page.screenshot({ path: file, fullPage: true });
    fs.copyFileSync(file, path.join(RENDERS_DIR, `${name}.png`));
};

// Fixed data, so the shots do not depend on what the test database holds.
const mockBusyApi = async (page) => {
    const waiting = buildWaiting();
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

const openBusy = async (page, size) => {
    await page.setViewportSize(size);
    await guardReadOnly(page);
    await mockBusyApi(page);
    await page.goto('/reminders');
    await page.getByRole('heading', { name: 'Reminders', level: 1 }).waitFor();
    await page.locator('.reminder-card').first().waitFor();
    await page.waitForLoadState('networkidle');
    // The fixed bottom nav and tray bar would cover cards in a full-page shot.
    await page.addStyleTag({ content: '.tab-bar, .tray-bar { display: none !important; }' });
};

const tops = async (locator, count) => {
    const boxes = await Promise.all(Array.from({ length: count }, (_, i) => locator.nth(i).boundingBox()));
    return boxes.map((box) => box.y);
};

const expectSameTop = async (page, count) => {
    const rows = page.locator('.waiting-row--card');
    const [first, ...rest] = await tops(rows, count);
    rest.forEach((top) => expect(Math.abs(top - first)).toBeLessThanOrEqual(SAME_TOP_PX));
};

const expectViewButtonsReadable = async (page) => {
    for (const name of ['Open', 'Snoozed', 'History']) {
        const size = await page.getByRole('button', { name, exact: true })
            .evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
        expect(size).toBeGreaterThanOrEqual(MIN_BUTTON_FONT_PX);
    }
};

const expectEightCardsShown = async (page) => {
    const rows = page.locator('.waiting-row--card');
    await expect(rows).toHaveCount(SHOWN_CARDS);
};

const expectLanesNearTop = async (page, size) => {
    const heading = page.getByRole('heading', { name: /^Overdue \(\d+\)$/, level: 2 });
    const box = await heading.boundingBox();
    expect(box.y).toBeLessThan(size.height * MAX_LANE_SCREENS);
};

const tagsBar = (page) => page.getByRole('group', { name: 'Tags' });

const expectTagCounts = async (page) => {
    for (const label of ['All (15)', 'Errands (4)', 'Home (4)', 'Work (4)', 'No tag (4)']) {
        await expect(tagsBar(page).getByRole('button', { name: label, exact: true })).toBeVisible();
    }
};

test.describe('busy reminders page', () => {
    test('desktop and tablet band, tags, filter and buttons', async ({ page }, testInfo) => {
        test.skip(testInfo.project.name !== 'desktop-1440', 'Wide layouts are shot on the desktop project');

        await openBusy(page, DESKTOP);
        await expectEightCardsShown(page);
        await expectSameTop(page, 4);
        await expect(page.getByRole('button', { name: `Show ${CARD_COUNT - SHOWN_CARDS} more`, exact: true })).toBeVisible();
        await expectLanesNearTop(page, DESKTOP);
        await expectViewButtonsReadable(page);
        await shot(page, 'busy-desktop');

        await page.setViewportSize(TABLET);
        await expectSameTop(page, 2);
        await expectLanesNearTop(page, TABLET);
        await shot(page, 'busy-tablet');
        await page.setViewportSize(DESKTOP);

        await page.getByRole('button', { name: `Show ${CARD_COUNT - SHOWN_CARDS} more`, exact: true }).click();
        await expect(page.locator('.waiting-row--card')).toHaveCount(CARD_COUNT);
        await expect(page.getByRole('button', { name: 'Show fewer', exact: true })).toBeVisible();
        await shot(page, 'busy-more-desktop');
        await page.getByRole('button', { name: 'Show fewer', exact: true }).click();

        await expectTagCounts(page);
        await shot(page, 'tags-desktop');

        await tagsBar(page).getByRole('button', { name: 'No tag (4)', exact: true }).click();
        await expect(page.locator('.reminder-card')).toHaveCount(4);
        await shot(page, 'no-tag-desktop');
        await tagsBar(page).getByRole('button', { name: 'All (15)', exact: true }).click();

        await expect(page.locator('.reminder-card').first()).toBeVisible();
        const card = page.locator('.reminder-card').first();
        await card.scrollIntoViewIfNeeded();
        for (const name of ['Done', 'Dismiss', 'Later', 'Edit']) {
            await expect(card.getByRole('button', { name, exact: true })).toBeVisible();
        }
        await shot(page, 'buttons-desktop');
    });

    test('phone band, Show more, tags and buttons', async ({ page }, testInfo) => {
        test.skip(testInfo.project.name !== 'iphone', 'The phone path only shows on the phone');

        await openBusy(page, PHONE);
        await expect(page.locator('.waiting-row--gate')).toHaveCount(3);
        await expect(page.locator('.waiting-row--card')).toHaveCount(PHONE_CARDS);
        await expect(page.getByRole('button', { name: `Show ${CARD_COUNT - PHONE_CARDS} more`, exact: true })).toBeVisible();
        await page.getByRole('button', { name: 'Filters', exact: true }).click();
        await expectViewButtonsReadable(page);
        await shot(page, 'busy-phone');

        await page.getByRole('button', { name: `Show ${CARD_COUNT - PHONE_CARDS} more`, exact: true }).click();
        await expect(page.getByRole('button', { name: 'Show fewer', exact: true })).toBeVisible();
        await shot(page, 'busy-phone-more');
        await page.getByRole('button', { name: 'Show fewer', exact: true }).click();

        await expectTagCounts(page);
        await shot(page, 'tags-phone');

        const card = page.locator('.reminder-card').first();
        await card.scrollIntoViewIfNeeded();
        for (const name of ['Done', 'Dismiss', 'Later', 'Edit']) {
            await expect(card.getByRole('button', { name, exact: true })).toBeVisible();
        }
        await shot(page, 'buttons-phone');
    });
});
