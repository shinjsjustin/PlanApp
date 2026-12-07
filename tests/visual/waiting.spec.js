'use strict';

const fs = require('fs');
const path = require('path');
const { test, expect } = require('@playwright/test');
const { guardReadOnly } = require('./session');

const SCREENSHOT_DIR = 'visual-screenshots';
const RENDERS_DIR = path.join('.handoffs', 'renders', 'IDEA-0036', 'P2');
const VIEWPORTS = {
    desktop: { width: 1440, height: 900 },
    phone: { width: 390, height: 844 },
};

const shot = async (page, name) => {
    fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
    fs.mkdirSync(RENDERS_DIR, { recursive: true });
    const file = path.join(SCREENSHOT_DIR, `${name}.png`);
    await page.screenshot({ path: file, fullPage: true });
    fs.copyFileSync(file, path.join(RENDERS_DIR, `${name}.png`));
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
        // The phone shows the 2 newest cards; the rest sit behind Show more.
        const showMore = page.getByRole('button', { name: /^Show \d+ more$/ });
        if (isPhone && (await showMore.isVisible())) await showMore.click();
        await expect(page.getByText('Pick a venue for the family dinner')).toBeVisible();
        // The fixed bottom nav and tray bar would cover cards in a full-page shot;
        // the tray has its own shots below.
        const hideNav = await page.addStyleTag({ content: '.tab-bar, .tray-bar { display: none !important; }' });
        await shot(page, `reminders-${label}-list`);
        await hideNav.evaluate((node) => node.remove());

        await page.getByRole('button', { name: /Pick a venue for the family dinner/ }).click();
        const panel = page.getByRole('complementary');
        await expect(panel.getByRole('button', { name: 'Done', exact: true })).toBeVisible();
        await expect(panel.getByRole('button', { name: 'Reply', exact: true })).toBeVisible();
        await expect(panel.getByRole('button', { name: 'Later', exact: true })).toBeVisible();
        await shot(page, `reminders-${label}-card`);
        await page.getByRole('button', { name: 'Reply', exact: true }).click();
        await expect(page.getByRole('button', { name: 'Add to tray' })).toBeVisible();
        await shot(page, `reminders-${label}-reply`);
        await page.getByRole('button', { name: 'Close', exact: true }).click();

        // The phone shows one lane at a time; Tomorrow's reminder is in Upcoming.
        if (isPhone) await page.getByRole('button', { name: /^Upcoming \(/ }).click();
        const reminder = page.locator('.reminder-card').filter({ hasText: 'Tomorrow: ' });
        await expect(reminder.getByRole('button', { name: 'Edit', exact: true })).toBeVisible();
        await expect(reminder.getByRole('button', { name: 'Dismiss', exact: true })).toBeVisible();
        // Hide the fixed bars so they can't clip the card's buttons; Dismiss only asks, No closes it.
        const hideBars = await page.addStyleTag({ content: '.tab-bar, .tray-bar { display: none !important; }' });
        await reminder.getByRole('button', { name: 'Dismiss', exact: true }).click();
        await expect(reminder.getByText('Are you sure?')).toBeVisible();
        await reminder.scrollIntoViewIfNeeded();
        await shot(page, `reminders-${label}-dismiss`);
        if (!isPhone) await shot(page, 'reminders-desktop-confirm');
        // A Waiting reload can already have closed the ask; No only closes it.
        const no = reminder.getByRole('button', { name: 'No', exact: true });
        if (await no.isVisible()) await no.click();
        await hideBars.evaluate((node) => node.remove());

        await page.getByRole('button', { name: /Plan the trip to Seoul/ }).click();
        await expect(page.getByRole('button', { name: 'Green' })).toBeVisible();
        await shot(page, `reminders-${label}-gate`);

        if (!isPhone) {
            await page.getByRole('button', { name: 'Reject', exact: true }).click();
            await expect(page.getByText('Why?')).toBeVisible();
            await shot(page, 'reminders-desktop-reject');
        }
    });

    test('tray states', async ({ page }, testInfo) => {
        const isPhone = testInfo.project.name === 'iphone';
        const label = isPhone ? 'phone' : 'desktop';
        await page.setViewportSize(VIEWPORTS[label]);
        await guardReadOnly(page);

        await openList(page);
        await expect(page.getByText(/2 ready for Bourne/)).toBeVisible();
        // The fixed bottom nav would hide the bar in a full-page phone shot, so it stays.
        await shot(page, `tray-${label}-closed`);
        await page.getByRole('button', { name: 'Open tray' }).click();
        await expect(page.getByRole('button', { name: 'Send to Bourne' })).toBeVisible();
        await shot(page, `tray-${label}-open`);

        const showBatch = async (receivedAt) => {
            await page.route('**/api/waiting', async (route) => {
                const response = await route.fetch();
                const body = await response.json();
                const lastBatch = { id: 1, text: '', lines: [], sentAt: new Date().toISOString(), sentBy: 'justin', receivedAt };
                await route.fulfill({ response, json: { ...body, data: { ...body.data, tray: { lines: [], autoSendAt: null, lastBatch } } } });
            });
            await openList(page);
        };

        await showBatch(null);
        await expect(page.getByText(/^Sent /)).toBeVisible();
        await shot(page, `tray-${label}-sent`);
        await page.unroute('**/api/waiting');

        await showBatch(new Date().toISOString());
        await expect(page.getByText('Bourne got it')).toBeVisible();
        await shot(page, `tray-${label}-got`);
    });
});
