'use strict';

const fs = require('fs');
const path = require('path');
const { test, expect } = require('@playwright/test');
const { guardReadOnly, savedToken, apiUrl } = require('./session');
const { dataOf } = require('../e2e/helpers');

const SCREENSHOT_DIR = 'visual-screenshots';
const RENDERS_DIR = path.join('.handoffs', 'renders', 'IDEA-0035', 'P3');
const PROJECT_TITLE = 'Western Digital rotor build';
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

const seededProjectId = async (request) => {
    const headers = { Authorization: `Bearer ${savedToken()}` };
    const projects = await dataOf(await request.get(`${apiUrl()}/projects`, { headers }));

    return projects.find((project) => project.title === PROJECT_TITLE).id;
};

test.describe('project fixes', () => {
    test('short description and phone back arrow', async ({ page, request }, testInfo) => {
        const isPhone = testInfo.project.name === 'iphone';
        const label = isPhone ? 'phone' : 'desktop';
        await page.setViewportSize(VIEWPORTS[label]);
        await guardReadOnly(page);

        await page.goto(`/projects/${await seededProjectId(request)}`);
        await page.waitForLoadState('networkidle');

        if (isPhone) {
            await expect(page.getByRole('button', { name: 'Back' })).toBeVisible();
            await shot(page, 'project-phone-back');
        } else {
            await expect(page.getByText('A realistic project with dated work and open to-dos.')).toBeVisible();
            await shot(page, 'project-desktop-description');
        }
    });
});
