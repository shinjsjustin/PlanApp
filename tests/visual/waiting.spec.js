'use strict';

const fs = require('fs');
const path = require('path');
const { test, expect } = require('@playwright/test');
const { guardReadOnly } = require('./session');

const SCREENSHOT_DIR = 'visual-screenshots';
const VIEWPORTS = {
    desktop: { width: 1440, height: 900 },
    phone: { width: 390, height: 844 },
};

const shot = async (page, name) => {
    fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, `${name}.png`), fullPage: true });
};

const openList = async (page) => {
    await page.goto('/reminders');
    await page.getByRole('heading', { name: 'GATES' }).waitFor();
    await page.waitForLoadState('networkidle');
};

test.describe('waiting', () => {
    test('list, card, reminder, gate and reject states', async ({ page }, testInfo) => {
        const isPhone = testInfo.project.name === 'iphone';
        const label = isPhone ? 'phone' : 'desktop';
        await page.setViewportSize(VIEWPORTS[label]);
        await guardReadOnly(page);

        await openList(page);
        await expect(page.getByText('Pick a venue for the family dinner')).toBeVisible();
        await shot(page, `reminders-${label}-list`);

        await page.getByRole('button', { name: /Pick a venue for the family dinner/ }).click();
        await page.getByRole('button', { name: 'Reply', exact: true }).click();
        await expect(page.getByRole('button', { name: 'Add to tray' })).toBeVisible();
        await shot(page, `reminders-${label}-card`);
        await page.getByRole('button', { name: 'Close', exact: true }).click();

        if (!isPhone) {
            await page.getByRole('button', { name: /^Tomorrow: / }).click();
            await page.getByRole('button', { name: 'Dismiss', exact: true }).click();
            await expect(page.getByText('Are you sure?')).toBeVisible();
            await shot(page, 'reminders-desktop-dismiss');
            await page.getByRole('button', { name: 'No', exact: true }).click();
            await page.getByRole('button', { name: 'Close', exact: true }).click();
        }

        await page.getByRole('button', { name: /Plan the trip to Seoul/ }).click();
        await expect(page.getByRole('button', { name: 'Green' })).toBeVisible();
        await shot(page, `reminders-${label}-gate`);

        if (!isPhone) {
            await page.getByRole('button', { name: 'Reject', exact: true }).click();
            await expect(page.getByText('Why?')).toBeVisible();
            await shot(page, 'reminders-desktop-reject');
        }
    });
});
