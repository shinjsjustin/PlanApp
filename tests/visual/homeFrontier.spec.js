'use strict';

const fs = require('fs');
const path = require('path');
const { test, expect } = require('@playwright/test');
const { guardReadOnly, apiUrl } = require('./session');

const RENDERS_DIR = path.join('.handoffs', 'renders', 'IDEA-0042', 'P1');
const DESKTOP = { width: 1440, height: 900 };
const PHONE = { width: 390, height: 844 };
const TIMESTAMP = '2026-01-05T09:00:00.000Z';

const SIZES = [
    ['iphone', PHONE, 'phone'],
    ['desktop-1440', DESKTOP, 'desktop'],
];

const baseCard = {
    description: null,
    color: null,
    createdAt: TIMESTAMP,
    updatedAt: TIMESTAMP,
    hasDecks: false,
};

// Local YYYY-MM-DD, as lib/dates todayKey computes it in the browser.
const todayKey = (page) => page.evaluate(() => {
    const now = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
});

const frontierCard = (today) => ({
    ...baseCard,
    id: 11,
    title: 'Garden shed',
    todoCount: 4,
    completedTodoCount: 1,
    frontier: {
        id: 90,
        todos: [
            { id: 1, text: 'Order the cedar boards', status: 'incomplete', linked: false },
            { id: 2, text: 'Book the electrician (from Kitchen)', status: 'incomplete', linked: true },
            { id: 3, text: 'Pour the concrete base', status: 'complete', linked: false },
        ],
    },
    datedSequences: [
        {
            id: 91,
            title: 'Saturday build',
            description: 'Saturday build',
            owner: 'justin',
            date: today,
            todos: [{ id: 4, text: 'Frame the north wall', status: 'incomplete' }],
        },
    ],
});

const emptyCard = {
    ...baseCard,
    id: 12,
    title: 'Garden shed',
    todoCount: 0,
    completedTodoCount: 0,
    frontier: { id: 92, todos: [] },
    datedSequences: [],
};

// Only the exact GET /api/projects url is stubbed; every other call falls through.
const stubProjects = (page, cards) => page.route(
    (candidate) => candidate.href === `${apiUrl()}/projects`,
    (route) => (route.request().method() === 'GET'
        ? route.fulfill({ json: { success: true, data: cards } })
        : route.abort())
);

const shot = (page, state, kind) => {
    fs.mkdirSync(RENDERS_DIR, { recursive: true });
    // CSS scale keeps the file at the viewport size even on a 3x device.
    return page.screenshot({ path: path.join(RENDERS_DIR, `${state}-${kind}.png`), scale: 'css' });
};

const openHome = async (page, cards) => {
    await stubProjects(page, cards);
    await page.goto('/projects');
    await page.getByRole('heading', { name: 'Garden shed', level: 3 }).waitFor();
    await page.waitForLoadState('networkidle');
};

for (const [projectName, size, kind] of SIZES) {
    test.describe(`${kind} Home card Frontier`, () => {
        test.beforeEach(async ({ page }, testInfo) => {
            test.skip(testInfo.project.name !== projectName, `${kind} is shot on the ${projectName} project`);
            await page.setViewportSize(size);
            await guardReadOnly(page);
        });

        test(`${kind} card shows the Frontier above today`, async ({ page }) => {
            await page.goto('/projects');
            const today = await todayKey(page);
            await openHome(page, [frontierCard(today)]);

            const card = page.locator('.project-card');
            const frontier = card.locator('.project-card-frontier');
            await expect(frontier.getByRole('heading', { name: 'Frontier' })).toBeVisible();
            await expect(frontier.locator('li')).toHaveText([
                'Order the cedar boards',
                'Book the electrician (from Kitchen)',
                'Pour the concrete base',
            ]);
            await expect(frontier.locator('li.today-todo--complete')).toHaveText('Pour the concrete base');
            await expect(card.getByRole('heading', { name: 'Saturday build' })).toBeVisible();
            await expect(card.getByText('Frame the north wall')).toBeVisible();

            const frontierBox = await frontier.boundingBox();
            const todayBox = await card.locator('.project-card-today-sequence').boundingBox();
            expect(todayBox.y).toBeGreaterThan(frontierBox.y + frontierBox.height - 1);
            await shot(page, 'frontier', kind);
        });

        test(`${kind} card with an empty Frontier shows its empty line`, async ({ page }) => {
            await openHome(page, [emptyCard]);

            const card = page.locator('.project-card');
            await expect(card.getByRole('heading', { name: 'Frontier' })).toBeVisible();
            await expect(card.getByText('Nothing on the Frontier.')).toBeVisible();
            await shot(page, 'empty', kind);
        });
    });
}
