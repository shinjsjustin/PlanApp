'use strict';

const fs = require('fs');
const path = require('path');
const { test, expect } = require('@playwright/test');
const { guardReadOnly } = require('./session');

const SCREENSHOT_DIR = 'visual-screenshots';
const RENDERS_DIR = path.join('.handoffs', 'renders', 'IDEA-0036', 'P2');
const DESKTOP = { width: 1440, height: 900 };
const TABLET = { width: 820, height: 1180 };
const PHONE = { width: 390, height: 844 };

const shot = async (page, name) => {
    fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
    fs.mkdirSync(RENDERS_DIR, { recursive: true });
    const file = path.join(SCREENSHOT_DIR, `${name}.png`);
    await page.screenshot({ path: file, fullPage: true });
    fs.copyFileSync(file, path.join(RENDERS_DIR, `${name}.png`));
};

const openLanes = async (page, size) => {
    await page.setViewportSize(size);
    await guardReadOnly(page);
    await page.goto('/reminders');
    await page.getByRole('heading', { name: 'Reminders', level: 1 }).waitFor();
    await page.locator('.reminder-card').first().waitFor();
    await page.waitForLoadState('networkidle');
    // The fixed bottom nav and tray bar would cover cards in a full-page shot.
    await page.addStyleTag({ content: '.tab-bar, .tray-bar { display: none !important; }' });
};

test.describe('reminder lanes', () => {
    test('desktop and tablet lanes, card panels and history', async ({ page }, testInfo) => {
        test.skip(testInfo.project.name !== 'desktop-1440', 'Wide layouts are shot on the desktop project');

        await openLanes(page, DESKTOP);
        for (const name of ['Overdue', 'Today', 'Upcoming', 'No date']) {
            await expect(page.getByRole('heading', { name: new RegExp(`^${name} \\(\\d+\\)$`), level: 2 })).toBeVisible();
        }
        const card = page.locator('.reminder-card').first();
        for (const name of ['Done', 'Later', 'Edit', 'Dismiss']) {
            await expect(card.getByRole('button', { name, exact: true })).toBeVisible();
        }
        await shot(page, 'lanes-desktop');

        await page.setViewportSize(TABLET);
        await expect(page.getByRole('heading', { name: 'GATES' })).toBeVisible();
        await shot(page, 'lanes-tablet');
        await page.setViewportSize(DESKTOP);

        // Later and Dismiss only open their choices; nothing is changed.
        await card.getByRole('button', { name: 'Later', exact: true }).click();
        for (const name of ['Tomorrow', 'Next week', 'Pick a date']) {
            await expect(card.getByRole('button', { name, exact: true })).toBeVisible();
        }
        await shot(page, 'card-later');

        await card.getByRole('button', { name: 'Dismiss', exact: true }).click();
        await expect(card.getByText('Are you sure?')).toBeVisible();
        await shot(page, 'card-confirm');

        await page.getByRole('button', { name: 'History', exact: true }).click();
        const finished = page.locator('.reminder-card').filter({ hasText: 'Send the signed rotor invoice' });
        await expect(finished.getByRole('button', { name: 'Reopen', exact: true })).toBeVisible();
        await expect(finished.getByRole('button', { name: 'Delete', exact: true })).toBeVisible();
        await shot(page, 'history-desktop');
    });

    test('phone lanes, lane switch and 3 cards', async ({ page }, testInfo) => {
        test.skip(testInfo.project.name !== 'iphone', 'The lane switch only shows on the phone');

        await openLanes(page, PHONE);
        await expect(page.getByRole('button', { name: 'Filters', exact: true })).toBeVisible();
        await expect(page.getByRole('button', { name: /^Overdue \(\d+\)$/ })).toHaveAttribute('aria-pressed', 'true');
        await shot(page, 'lanes-phone');

        await page.getByRole('button', { name: /^Today \(\d+\)$/ }).click();
        await expect(page.getByRole('button', { name: /^Today \(\d+\)$/ })).toHaveAttribute('aria-pressed', 'true');
        await shot(page, 'phone-today');

        // The seed has 3 Waiting cards, all of them shown, so there is nothing to expand.
        await expect(page.locator('.waiting-row--card')).toHaveCount(3);
        await expect(page.getByRole('button', { name: 'See all', exact: true })).toHaveCount(0);
        await shot(page, 'phone-more');
    });
});
