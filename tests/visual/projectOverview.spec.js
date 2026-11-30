'use strict';

const fs = require('fs');
const path = require('path');
const { test, expect } = require('@playwright/test');
const { guardReadOnly, savedToken, apiUrl } = require('./session');
const { dataOf } = require('../e2e/helpers');

const SCREENSHOT_DIR = 'visual-screenshots';
const PROJECT_TITLE = 'Western Digital rotor build';
const VIEWPORTS = {
    desktop: { width: 1440, height: 900 },
    phone: { width: 390, height: 844 },
};

// A full-page shot keeps fixed elements where the viewport ends, so the
// project tab bar would sit over the content. Grow the viewport to the whole
// page first so the bar lands below it, then put the size back.
const shot = async (page, name) => {
    fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
    const viewport = page.viewportSize();
    const fullHeight = await page.evaluate(() => document.documentElement.scrollHeight);
    await page.setViewportSize({ width: viewport.width, height: Math.max(viewport.height, fullHeight) });
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, `${name}.png`), fullPage: true });
    await page.setViewportSize(viewport);
};

// The seeded project's id, found by title among the visual user's projects.
const seededProjectId = async (request) => {
    const headers = { Authorization: `Bearer ${savedToken()}` };
    const projects = await dataOf(await request.get(`${apiUrl()}/projects`, { headers }));

    return projects.find((project) => project.title === PROJECT_TITLE).id;
};

test.describe('project overview', () => {
    test('overview and notes states', async ({ page, request }, testInfo) => {
        const isPhone = testInfo.project.name === 'iphone';
        const label = isPhone ? 'phone' : 'desktop';
        await page.setViewportSize(VIEWPORTS[label]);
        await guardReadOnly(page);

        const projectId = await seededProjectId(request);
        await page.goto(`/projects/${projectId}`);
        await page.getByRole('region', { name: 'Blockers' }).waitFor();
        await expect(page.getByText('Checked supplier prices')).toBeVisible();
        await page.waitForLoadState('networkidle');
        await shot(page, `project-${label}-overview`);

        if (!isPhone) {
            await page.getByRole('button', { name: 'Options for Waiting on the rotor bearings' }).click();
            await page.getByRole('menuitem', { name: 'Edit' }).click();
            await expect(page.getByRole('textbox', { name: 'Blocker detail' })).toHaveValue('Supplier quoted two weeks.');
            await shot(page, 'project-desktop-blocker-edit');
            await page.getByRole('button', { name: 'Cancel' }).click();
        }

        await page.getByRole('navigation', { name: 'Project tabs' }).getByRole('button', { name: 'Notes' }).click();
        await page.getByRole('region', { name: 'Notes' }).waitFor();
        await page.getByRole('button', { name: /Test stand ideas/ }).click();
        await expect(page.getByRole('button', { name: 'Save' })).toBeVisible();
        await expect(page.getByRole('button', { name: 'Delete' })).toBeVisible();
        await shot(page, `project-${label}-notes`);
    });
});
