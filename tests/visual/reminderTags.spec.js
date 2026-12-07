'use strict';

const fs = require('fs');
const path = require('path');
const { test, expect } = require('@playwright/test');
const { guardReadOnly } = require('./session');

const SCREENSHOT_DIR = 'visual-screenshots';
const RENDERS_DIR = path.join('.handoffs', 'renders', 'IDEA-0036', 'P4');
const DESKTOP = { width: 1440, height: 900 };
const TABLET = { width: 820, height: 1180 };
const PHONE = { width: 390, height: 844 };
const NEW_TAG = 'Garage';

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

const tagsBar = (page) => page.getByRole('group', { name: 'Tags' });

test.describe('reminder tags', () => {
    test('desktop and tablet tags, picker, created tag and filter', async ({ page }, testInfo) => {
        test.skip(testInfo.project.name !== 'desktop-1440', 'Wide layouts are shot on the desktop project');

        await openLanes(page, DESKTOP);
        await expect(tagsBar(page).getByRole('button', { name: /^Errands \(\d+\)$/ })).toBeVisible();
        await expect(tagsBar(page).getByRole('button', { name: /^Work \(\d+\)$/ })).toBeVisible();
        await shot(page, 'tags-desktop');

        await page.setViewportSize(TABLET);
        await expect(tagsBar(page)).toBeVisible();
        await shot(page, 'tags-tablet');
        await page.setViewportSize(DESKTOP);

        // Typing a name only opens the picker; nothing is saved until Create tag.
        const card = page.locator('.reminder-card').first();
        await card.getByRole('button', { name: '+ Tag', exact: true }).click();
        await card.getByLabel('Tag name').fill(NEW_TAG);
        await expect(card.getByRole('button', { name: 'Create tag', exact: true })).toBeVisible();
        await shot(page, 'tag-picker');

        if (!process.env.VISUAL_BASE_URL) {
            await card.getByRole('button', { name: 'Create tag', exact: true }).click();
            await page.reload();
            await page.locator('.reminder-card').first().waitFor();
            await page.waitForLoadState('networkidle');
            await page.addStyleTag({ content: '.tab-bar, .tray-bar { display: none !important; }' });
            await expect(page.locator('.reminder-tag-pill', { hasText: NEW_TAG }).first()).toBeVisible();
            await expect(tagsBar(page).getByRole('button', { name: new RegExp(`^${NEW_TAG} \\(\\d+\\)$`) })).toBeVisible();
            await shot(page, 'tag-created');
        }

        await tagsBar(page).getByRole('button', { name: /^Errands \(\d+\)$/ }).click();
        await expect(page.getByText(/^Showing \d+ of \d+ tagged Errands/)).toBeVisible();
        await expect(page.getByText('Nothing here').first()).toBeVisible();
        await expect(page.getByRole('button', { name: 'Clear filter', exact: true })).toBeVisible();
        await shot(page, 'tag-filter-desktop');
    });

    test('phone tags and filtered lane switch', async ({ page }, testInfo) => {
        test.skip(testInfo.project.name !== 'iphone', 'The lane switch only shows on the phone');

        await openLanes(page, PHONE);
        await expect(tagsBar(page)).toBeVisible();
        await shot(page, 'tags-phone');

        // Typing a name only opens the picker; Cancel closes it without saving.
        const card = page.locator('.reminder-card').first();
        await card.getByRole('button', { name: '+ Tag', exact: true }).click();
        await card.getByLabel('Tag name').fill(NEW_TAG);
        await expect(card.getByRole('button', { name: 'Create tag', exact: true })).toBeVisible();
        await shot(page, 'tag-picker-phone');
        await card.getByRole('button', { name: 'Cancel', exact: true }).click();

        await tagsBar(page).getByRole('button', { name: /^Errands \(\d+\)$/ }).click();
        await expect(page.getByText(/^Showing \d+ of \d+ tagged Errands/)).toBeVisible();
        await expect(page.getByRole('button', { name: 'Clear filter', exact: true })).toBeVisible();
        await page.getByRole('button', { name: 'Overdue (0)', exact: true }).click();
        await expect(page.getByText('Nothing here').first()).toBeVisible();
        await shot(page, 'tag-filter-phone');
    });
});
