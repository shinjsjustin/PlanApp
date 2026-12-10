'use strict';

const fs = require('fs');
const path = require('path');
const { test, expect } = require('@playwright/test');
const { guardReadOnly, apiUrl } = require('./session');
const { CARD_COUNT, buildWaiting } = require('./fixtures/busyReminders');

const RENDERS_DIR = path.join('.handoffs', 'renders', 'IDEA-0041', 'P1');
const DESKTOP = { width: 1440, height: 900 };
const PHONE = { width: 390, height: 844 };
const PHONE_TABS = ['Home', 'Waiting', 'Calendar', 'Thoughts', 'Chores', 'Address Book'];
const CARD_BUTTONS = ['+ Tag', 'Done', 'Reply', 'Later'];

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
    await page.goto('/waiting');
    await page.getByRole('heading', { name: 'Waiting', level: 1 }).waitFor();
    await page.locator('.waiting-row--card').first().waitFor();
    await page.waitForLoadState('networkidle');
};

const cardOf = (page, owner) => page.locator('.waiting-row--card').filter({ has: page.locator('.waiting-owner', { hasText: owner }) }).first();

// Every button shows, and they sit in one column to the right of the title.
const checkCard = async (card) => {
    const titleBox = await card.locator('.waiting-title').boundingBox();
    const xs = [];
    for (const name of CARD_BUTTONS) {
        const button = card.getByRole('button', { name, exact: true });
        await expect(button).toBeVisible();
        const box = await button.boundingBox();
        expect(box.x).toBeGreaterThan(titleBox.x);
        xs.push(box.x);
    }
    expect(Math.max(...xs) - Math.min(...xs)).toBeLessThan(titleBox.width);
};

const shootStates = async (page, kind) => {
    await expect(page.locator('.waiting-row--card')).toHaveCount(CARD_COUNT);
    await checkCard(cardOf(page, 'Justin'));
    await checkCard(cardOf(page, 'Bourne'));
    if (kind === 'phone') {
        const tabs = page.getByRole('navigation', { name: 'Tabs' });
        await expect(tabs.getByRole('link')).toHaveText(PHONE_TABS);
    }
    await shot(page, 'cards', kind);

    const justin = cardOf(page, 'Justin');
    await justin.getByRole('button', { name: 'Reply', exact: true }).click();
    await expect(justin.getByLabel('Your reply')).toBeVisible();
    await shot(page, 'reply', kind);

    const bourne = cardOf(page, 'Bourne');
    await bourne.getByRole('button', { name: '+ Tag', exact: true }).click();
    await expect(bourne.getByRole('button', { name: 'Cancel' })).toBeVisible();
    await shot(page, 'tag', kind);
};

const checkRedirect = async (page) => {
    await page.goto('/reminders');
    await expect(page).toHaveURL(/\/waiting$/);
    await page.getByRole('heading', { name: 'Waiting', level: 1 }).waitFor();
};

test('phone Waiting cards stack their buttons and shoot every state', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'iphone', 'Phone is shot on the iphone project');

    await openPage(page, PHONE);
    await shootStates(page, 'phone');
    await checkRedirect(page);
});

test('desktop Waiting cards stack their buttons and shoot every state', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-1440', 'Desktop is shot on the desktop project');

    await openPage(page, DESKTOP);
    await shootStates(page, 'desktop');
    await checkRedirect(page);
});
