'use strict';

const { test, expect } = require('@playwright/test');
const { guardReadOnly, apiUrl } = require('./session');

const DESKTOP = { width: 1440, height: 900 };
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

const overlaps = (a, b) =>
    a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

const expectNoOverlap = async (home, other, label) => {
    await other.waitFor();
    const homeBox = await home.boundingBox();
    const otherBox = await other.boundingBox();
    expect(overlaps(homeBox, otherBox), `Home link overlaps ${label}`).toBe(false);
};

test.describe('desktop Home link', () => {
    test.beforeEach(async ({ page }, testInfo) => {
        test.skip(testInfo.project.name !== 'desktop-1440', 'the Home link is desktop-only');
        await page.setViewportSize(DESKTOP);
        await guardReadOnly(page);
    });

    test('on Calendar it clears the heading and All projects, and goes to /projects', async ({ page }) => {
        await page.goto('/calendar');
        const home = page.locator('.home-link');
        await home.waitFor();
        await page.waitForLoadState('networkidle');

        await expect(home).toHaveAttribute('href', '/projects');
        await expectNoOverlap(home, page.getByRole('heading', { level: 1 }).first(), 'the Calendar heading');
        await expectNoOverlap(home, page.getByRole('link', { name: 'All projects' }), 'All projects');
    });

    test('on a project page it clears the heading and All projects, and goes to /projects', async ({ page }) => {
        await stubProject(page);
        await page.goto(`/projects/${PROJECT_ID}?tab=todos`);
        const home = page.locator('.home-link');
        await home.waitFor();
        await page.waitForLoadState('networkidle');

        await expect(home).toHaveAttribute('href', '/projects');
        await expectNoOverlap(home, page.getByRole('heading', { name: 'Garden shed', level: 1 }), 'the project heading');
        await expectNoOverlap(home, page.getByRole('link', { name: 'All projects' }), 'All projects');
    });
});
