'use strict';

const fs = require('fs');
const path = require('path');
const { test, expect } = require('@playwright/test');
const { guardReadOnly, apiUrl } = require('./session');

const RENDERS_DIR = path.join('.handoffs', 'renders', 'IDEA-0041', 'P2');
const DESKTOP = { width: 1440, height: 900 };
const PHONE = { width: 390, height: 844 };
const PROJECT_ID = 7;
const TIMESTAMP = '2026-01-05T09:00:00.000Z';

const shot = (page, state, kind) => {
    fs.mkdirSync(RENDERS_DIR, { recursive: true });
    // CSS scale keeps the file at the viewport size even on a 3x device.
    return page.screenshot({ path: path.join(RENDERS_DIR, `${state}-${kind}.png`), scale: 'css' });
};

const buildProject = (hasDecks) => ({
    id: PROJECT_ID,
    title: 'Garden shed',
    description: null,
    color: null,
    todoCount: 0,
    completedTodoCount: 0,
    createdAt: TIMESTAMP,
    updatedAt: TIMESTAMP,
    hasDecks,
});

// Only the exact GET url is stubbed; every other call falls through.
const stubGet = (page, url, data) => page.route(
    (candidate) => candidate.href === `${apiUrl()}${url}`,
    (route) => (route.request().method() === 'GET'
        ? route.fulfill({ json: { success: true, data } })
        : route.abort())
);

const stubProject = (page, hasDecks) => stubGet(page, `/projects/${PROJECT_ID}`, {
    project: buildProject(hasDecks),
    layers: [],
    sequences: [],
    todos: [],
});

const openProject = async (page, size, hasDecks) => {
    await page.setViewportSize(size);
    await guardReadOnly(page);
    await stubProject(page, hasDecks);
    await page.goto(`/projects/${PROJECT_ID}?tab=todos`);
    await page.getByRole('heading', { name: 'Garden shed', level: 1 }).waitFor();
    await page.waitForLoadState('networkidle');
};

const checkHome = async (page, size, kind) => {
    await page.setViewportSize(size);
    await guardReadOnly(page);
    await stubGet(page, '/projects', [buildProject(false)]);
    await page.goto('/projects');
    await page.getByRole('link', { name: 'Settings', exact: true }).waitFor();
    await page.waitForLoadState('networkidle');

    await expect(page.getByRole('link', { name: 'Settings', exact: true })).toHaveAttribute('href', '/shortcuts');
    await expect(page.getByRole('link', { name: 'Rhythm' })).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Combinations' })).toHaveCount(0);
    await shot(page, 'home', kind);
};

const checkProject = async (page, size, kind) => {
    await openProject(page, size, true);
    const link = page.getByRole('link', { name: 'Combinations', exact: true });
    await expect(link).toHaveAttribute('href', `/combinations?project=${PROJECT_ID}`);
    await shot(page, 'project', kind);
};

const checkPlain = async (page, size, kind) => {
    await openProject(page, size, false);
    await expect(page.getByRole('link', { name: 'Combinations' })).toHaveCount(0);
    await shot(page, 'plain', kind);
};

// Unstubbed, so the seeded rhythm anchors draw on the Plan view.
const checkRhythm = async (page, size, kind) => {
    await page.setViewportSize(size);
    await guardReadOnly(page);
    await page.goto('/rhythm');
    await expect(page).toHaveURL(/\/calendar$/);
    await page.getByRole('group', { name: 'Calendar view' }).getByRole('button', { name: 'Plan' }).click();
    await page.locator(kind === 'phone' ? '.phone-day .day-grid' : '.day-grid').first().waitFor();
    const marker = page.locator('.rhythm-marker').first();
    await marker.waitFor();
    await marker.scrollIntoViewIfNeeded();
    await expect(marker).toBeVisible();
    await shot(page, 'rhythm', kind);
};

const SIZES = [
    ['iphone', PHONE, 'phone'],
    ['desktop-1440', DESKTOP, 'desktop'],
];

for (const [projectName, size, kind] of SIZES) {
    test.describe(`${kind} tidy links`, () => {
        test.beforeEach(({}, testInfo) => {
            test.skip(testInfo.project.name !== projectName, `${kind} is shot on the ${projectName} project`);
        });

        test(`${kind} Home shows Settings and no Rhythm or Combinations`, async ({ page }) => {
            await checkHome(page, size, kind);
        });

        test(`${kind} project with decks links to Combinations`, async ({ page }) => {
            await checkProject(page, size, kind);
        });

        test(`${kind} project without decks has no Combinations link`, async ({ page }) => {
            await checkPlain(page, size, kind);
        });

        test(`${kind} /rhythm lands on Calendar Plan view with anchors`, async ({ page }) => {
            await checkRhythm(page, size, kind);
        });
    });
}
