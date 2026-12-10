'use strict';

const fs = require('fs');
const path = require('path');
const { test, expect } = require('@playwright/test');
const { guardReadOnly, apiUrl } = require('./session');

const RENDERS_DIR = path.join('.handoffs', 'renders', 'IDEA-0041', 'P3');
const DESKTOP = { width: 1440, height: 900 };
const PHONE = { width: 390, height: 844 };
const PROJECT_ID = 7;
const TIMESTAMP = '2026-01-05T09:00:00.000Z';

const project = {
    id: PROJECT_ID,
    title: 'Garden shed',
    description: null,
    color: null,
    todoCount: 0,
    completedTodoCount: 0,
    createdAt: TIMESTAMP,
    updatedAt: TIMESTAMP,
    hasDecks: false,
};

// Only the exact GET url is stubbed; every other call falls through.
const stubProject = (page) => page.route(
    (candidate) => candidate.href === `${apiUrl()}/projects/${PROJECT_ID}`,
    (route) => (route.request().method() === 'GET'
        ? route.fulfill({ json: { success: true, data: { project, layers: [], sequences: [], todos: [] } } })
        : route.abort())
);

const shot = (page, state, kind) => {
    fs.mkdirSync(RENDERS_DIR, { recursive: true });
    // CSS scale keeps the file at the viewport size even on a 3x device.
    return page.screenshot({ path: path.join(RENDERS_DIR, `${state}-${kind}.png`), scale: 'css' });
};

const overlaps = (a, b) =>
    a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

const expectNoOverlap = async (home, other, label) => {
    await other.waitFor();
    const homeBox = await home.boundingBox();
    const otherBox = await other.boundingBox();
    expect(overlaps(homeBox, otherBox), `Home link overlaps ${label}`).toBe(false);
};

const SIZES = [
    ['iphone', PHONE, 'phone'],
    ['desktop-1440', DESKTOP, 'desktop'],
];

const openCalendar = async (page) => {
    await page.goto('/calendar');
    await page.getByRole('heading', { level: 1 }).first().waitFor();
    await page.waitForLoadState('networkidle');
};

const openProject = async (page) => {
    await stubProject(page);
    await page.goto(`/projects/${PROJECT_ID}?tab=todos`);
    await page.getByRole('heading', { name: 'Garden shed', level: 1 }).waitFor();
    await page.waitForLoadState('networkidle');
};

const openSettings = async (page) => {
    await page.goto('/shortcuts');
    await page.getByRole('heading', { name: 'Shortcuts', level: 1 }).waitFor();
    await page.waitForLoadState('networkidle');
};

// Where the Home link shows, it must clear the page's own controls.
const expectHomeClear = async (page, kind, others) => {
    const home = page.locator('.home-link');
    if (kind === 'phone') {
        await expect(home).toHaveCount(0);
        return;
    }
    await home.waitFor();
    await expect(home).toHaveAttribute('href', '/projects');
    for (const [locator, label] of others) await expectNoOverlap(home, locator, label);
};

for (const [projectName, size, kind] of SIZES) {
    test.describe(`${kind} Home link`, () => {
        test.beforeEach(async ({ page }, testInfo) => {
            test.skip(testInfo.project.name !== projectName, `${kind} is shot on the ${projectName} project`);
            await page.setViewportSize(size);
            await guardReadOnly(page);
        });

        test(`${kind} Calendar heading is not covered by Home`, async ({ page }) => {
            await openCalendar(page);
            await expectHomeClear(page, kind, [
                [page.getByRole('heading', { level: 1 }).first(), 'the Calendar heading'],
            ]);
            await shot(page, 'calendar', kind);
        });

        test(`${kind} project All projects button is not covered by Home`, async ({ page }) => {
            await openProject(page);
            await expectHomeClear(page, kind, [
                [page.getByRole('heading', { name: 'Garden shed', level: 1 }), 'the project heading'],
                [page.getByRole('link', { name: 'All projects' }), 'All projects'],
                [page.getByRole('navigation', { name: 'Project tabs' }), 'the project tab bar'],
            ]);
            await shot(page, 'project', kind);
        });

        test(`${kind} settings Home link clears the page heading`, async ({ page }) => {
            await openSettings(page);
            const home = page.locator('.home-link');
            if (await home.count()) {
                await expectNoOverlap(home, page.locator('h1').first(), 'the settings heading');
            }
            await shot(page, 'settings', kind);
        });
    });
}
