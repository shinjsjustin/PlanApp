'use strict';

const { test, expect } = require('@playwright/test');
const { guardReadOnly, listProjects, savedToken } = require('./session');

const colourOf = (locator) => locator.evaluate((el) => getComputedStyle(el).color);

const openReminders = async (page) => {
    await guardReadOnly(page);
    await page.goto('/reminders');
    await page.getByRole('heading', { name: 'Reminders', level: 1 }).waitFor();
    await page.locator('.reminder-card').first().waitFor();
};

// The phone hides Place, views and Sort behind the More menu.
const showFilters = async (page) => {
    const filters = page.getByRole('button', { name: 'More', exact: true });
    if (await filters.isVisible()) await filters.click();
};

test.describe('reminders page', () => {
    test('reminders Place and Sort labels match the heading colour', async ({ page }) => {
        await openReminders(page);
        await showFilters(page);
        const heading = await colourOf(page.locator('h1'));
        for (const name of ['Place', 'Sort']) {
            expect(await colourOf(page.locator('.reminders-controls label').filter({ hasText: new RegExp(`^${name}`) }))).toBe(heading);
        }
    });

    test('reminders open card has no Delete button', async ({ page }) => {
        await openReminders(page);
        const card = page.locator('.reminder-card').first();
        await expect(card.getByRole('button', { name: 'Edit', exact: true })).toBeVisible();
        await expect(card.getByRole('button', { name: 'Delete', exact: true })).toHaveCount(0);
    });

    test('reminders edit form offers Delete', async ({ page }) => {
        await openReminders(page);
        await page.addStyleTag({ content: '.tab-bar, .tray-bar { display: none !important; }' });
        await page.locator('.reminder-card').first().getByRole('button', { name: 'Edit', exact: true }).click();
        await expect(page.getByRole('dialog').getByRole('button', { name: 'Delete' })).toBeVisible();
    });

    test('reminders are split into due lanes', async ({ page }, testInfo) => {
        await openReminders(page);
        // Today turns Overdue after 3pm, so it may be empty; every lane still shows.
        for (const name of ['Overdue', 'Today', 'Upcoming', 'No date']) {
            if (testInfo.project.name === 'iphone') {
                await expect(page.getByRole('button', { name: new RegExp(`^${name} \\(\\d+\\)$`) })).toBeVisible();
            } else {
                await expect(page.getByRole('heading', { name: new RegExp(`^${name} \\(\\d+\\)$`), level: 2 })).toBeVisible();
            }
        }
    });
});

test.describe('tab bar', () => {
    test.beforeEach(({}, testInfo) => {
        test.skip(testInfo.project.name !== 'iphone', 'The tab bar only shows on the phone');
    });

    const expectBarFits = async (page, barSelector = '.tab-bar') => {
        await page.locator(barSelector).waitFor();
        const result = await page.evaluate((selector) => {
            const width = document.documentElement.clientWidth;
            const nav = document.querySelector(selector);
            const bad = [...nav.querySelectorAll('.tab-bar-link, .tab-bar-back, .project-tab-bar-item')].flatMap((el) => {
                const { left, right } = el.getBoundingClientRect();
                const problems = [];
                if (el.scrollWidth > el.clientWidth) problems.push('text clipped');
                if (left < 0 || right > width) problems.push('outside viewport');
                return problems.map((problem) => `${el.textContent}: ${problem}`);
            });
            return { bad, navOverflow: nav.scrollWidth > nav.clientWidth };
        }, barSelector);
        expect(result.bad).toEqual([]);
        expect(result.navOverflow).toBe(false);
    };

    test('tab bar fits on the reminders page', async ({ page }) => {
        await guardReadOnly(page);
        await page.goto('/reminders');
        await expectBarFits(page);
    });

    test('tab bar fits on a project page', async ({ page, request }) => {
        await guardReadOnly(page);
        const [id] = await listProjects(request, savedToken());
        await page.goto(`/projects/${id}`);
        await expectBarFits(page, '.project-tab-bar');
    });
});
