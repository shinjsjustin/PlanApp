'use strict';

const fs = require('fs');
const path = require('path');
const { test, expect } = require('@playwright/test');
const { guardReadOnly, apiUrl } = require('./session');

const RENDERS_DIR = path.join('.handoffs', 'renders', 'IDEA-0044', 'P5');
const DESKTOP = { width: 1440, height: 900 };
const PHONE = { width: 390, height: 844 };
const MS_PER_DAY = 24 * 60 * 60 * 1000;
const PAST_RIGHT_EDGE_DAYS = 40;
const PHONE_TABS_WITH_TRACK = 'Track';

const dateKey = (offsetDays) => new Date(Date.now() + offsetDays * MS_PER_DAY).toISOString().slice(0, 10);

const HOME = { projectId: 1, projectTitle: 'Home move', projectColor: '#2f6fab' };
const GARDEN = { projectId: 2, projectTitle: 'Garden', projectColor: '#3f8f4f' };

const trayEntry = (todoId, text, project) => ({ todoId, text, ...project });
const item = (todoId, text, project, dayOffset) => ({
    ...trayEntry(todoId, text, project),
    id: `card-${todoId}`,
    trackedAt: new Date().toISOString(),
    dueDate: dateKey(dayOffset),
});

const buildTrack = () => ({
    today: dateKey(0),
    tray: [
        trayEntry(11, 'Book the movers', HOME),
        trayEntry(12, 'Change the address', HOME),
        trayEntry(13, 'Buy mulch', GARDEN),
        trayEntry(14, 'Prune the roses', GARDEN),
    ],
    items: [
        item(21, 'Pack the kitchen', HOME, 5),
        item(22, 'Return the keys', HOME, 0),
        item(23, 'Plant the orchard', GARDEN, PAST_RIGHT_EDGE_DAYS),
    ],
});

const shot = (page, state, kind) => {
    fs.mkdirSync(RENDERS_DIR, { recursive: true });
    // CSS scale keeps the file at the viewport size even on a 3x device.
    return page.screenshot({ path: path.join(RENDERS_DIR, `${state}-${kind}.png`), fullPage: true, scale: 'css' });
};

// Only GET /api/track is stubbed; every other /api/track call is aborted.
const mockTrack = async (page) => {
    const track = buildTrack();
    await page.route((url) => url.href.startsWith(`${apiUrl()}/track`), (route) => (
        route.request().method() === 'GET' && new URL(route.request().url()).pathname.endsWith('/api/track')
            ? route.fulfill({ json: { success: true, data: track } })
            : route.abort()
    ));
};

const openTrack = async (page, size, url) => {
    await page.setViewportSize(size);
    await guardReadOnly(page);
    await mockTrack(page);
    await page.goto(url);
    await page.locator('.track-tray-entry').first().waitFor();
    await page.locator('.track-bar').first().waitFor();
    await page.waitForLoadState('networkidle');
};

const shootStates = async (page, kind, size) => {
    await openTrack(page, size, '/track');
    await expect(page.locator('.track-tray-entry')).toHaveCount(4);
    await expect(page.getByRole('button', { name: 'Done' })).toHaveCount(3);
    await expect(page.getByRole('button', { name: 'Remove' })).toHaveCount(3);
    await shot(page, 'track', kind);

    await page.getByRole('button', { name: 'Track', exact: true }).first().click();
    await expect(page.getByRole('dialog', { name: 'Deadline' })).toBeVisible();
    await shot(page, 'deadline', kind);

    await guardReadOnly(page);
    await page.goto('/lived');
    await page.locator('.lived-day').waitFor();
    await expect(page.getByRole('heading', { name: 'Lived', level: 1 })).toBeVisible();
    await shot(page, 'lived', kind);

    await page.goto('/calendar');
    await expect(page).toHaveURL(/\/track$/);
    await page.locator('.track-tray-entry').first().waitFor();
    await page.waitForLoadState('networkidle');
    if (kind === 'phone') {
        const tabs = page.getByRole('navigation', { name: 'Tabs' });
        await expect(tabs.getByRole('link', { name: PHONE_TABS_WITH_TRACK })).toBeVisible();
    }
    await shot(page, 'calendar', kind);
};

test('phone Track, deadline, Lived and calendar redirect shoot every state', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'iphone', 'Phone is shot on the iphone project');
    await shootStates(page, 'phone', PHONE);
});

test('desktop Track, deadline, Lived and calendar redirect shoot every state', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-1440', 'Desktop is shot on the desktop project');
    await shootStates(page, 'desktop', DESKTOP);
});
