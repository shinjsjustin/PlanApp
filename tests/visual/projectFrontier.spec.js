'use strict';

const fs = require('fs');
const path = require('path');
const { test, expect } = require('@playwright/test');
const { guardReadOnly, apiUrl } = require('./session');

const RENDERS_DIR = path.join('.handoffs', 'renders', 'IDEA-0041', 'P4');
const DESKTOP = { width: 1440, height: 900 };
const PHONE = { width: 390, height: 844 };
const PROJECT_ID = 7;
const FRONTIER_ID = 71;
const SHED_ID = 72;
const TIMESTAMP = '2026-01-05T09:00:00.000Z';
const THOUGHTS_TEXT = 'Paint the door green\nCheck the roof flashing';
const LINKED_TODO = 'Order roof flashing';

const layer = { id: 61, projectId: PROJECT_ID, title: 'Build', position: 0, createdAt: TIMESTAMP, updatedAt: TIMESTAMP };

const sequence = (id, title, position, isFrontier) => ({
    id,
    projectId: PROJECT_ID,
    layerId: layer.id,
    title,
    description: null,
    isBlocked: false,
    isCollapsed: false,
    isFrontier,
    owner: 'justin',
    placeId: null,
    position,
    createdAt: TIMESTAMP,
    updatedAt: TIMESTAMP,
});

const todo = (id, sequenceId, text, position, frontierPosition) => ({
    id,
    projectId: PROJECT_ID,
    sequenceId,
    text,
    note: null,
    status: 'incomplete',
    completedAt: null,
    frontierPosition,
    placeId: null,
    position,
    createdAt: TIMESTAMP,
    updatedAt: TIMESTAMP,
});

const graph = {
    project: {
        id: PROJECT_ID,
        title: 'Garden shed',
        description: null,
        color: null,
        todoCount: 2,
        completedTodoCount: 0,
        createdAt: TIMESTAMP,
        updatedAt: TIMESTAMP,
        hasDecks: false,
    },
    layers: [layer],
    sequences: [sequence(SHED_ID, 'Shed walls', 0, false), sequence(FRONTIER_ID, 'Frontier', 1, true)],
    todos: [todo(81, SHED_ID, LINKED_TODO, 0, 0), todo(82, SHED_ID, 'Cut the studs', 1, null)],
};

const overview = {
    purpose: 'A dry place for the mower',
    purposeUpdatedAt: TIMESTAMP,
    blockers: [],
    frontierSequenceId: FRONTIER_ID,
    latestNote: null,
    changes: [],
};

const thoughts = {
    projectId: PROJECT_ID,
    projectTitle: 'Garden shed',
    text: THOUGHTS_TEXT,
    version: 1,
    updatedAt: TIMESTAMP,
};

// Only these exact GET urls are stubbed; every other call falls through or aborts.
const STUBS = {
    [`/projects/${PROJECT_ID}`]: graph,
    [`/projects/${PROJECT_ID}/overview`]: overview,
    [`/projects/${PROJECT_ID}/thoughts`]: thoughts,
};

const stubProject = (page) => page.route(
    (candidate) => candidate.href.startsWith(`${apiUrl()}/projects/${PROJECT_ID}`)
        && candidate.href.replace(apiUrl(), '').split('?')[0] in STUBS,
    (route) => {
        const stubbed = STUBS[route.request().url().replace(apiUrl(), '').split('?')[0]];
        return route.request().method() === 'GET'
            ? route.fulfill({ json: { success: true, data: stubbed } })
            : route.abort();
    }
);

const shot = (page, state, kind) => {
    fs.mkdirSync(RENDERS_DIR, { recursive: true });
    // CSS scale keeps the file at the viewport size even on a 3x device.
    return page.screenshot({ path: path.join(RENDERS_DIR, `${state}-${kind}.png`), scale: 'css', fullPage: true });
};

const SIZES = [
    ['iphone', PHONE, 'phone'],
    ['desktop-1440', DESKTOP, 'desktop'],
];

const open = async (page, url) => {
    await stubProject(page);
    await page.goto(url);
    await page.getByRole('heading', { name: 'Garden shed', level: 1 }).waitFor();
};

for (const [projectName, size, kind] of SIZES) {
    test.describe(`${kind} project Frontier and Thoughts`, () => {
        test.beforeEach(async ({ page }, testInfo) => {
            test.skip(testInfo.project.name !== projectName, `${kind} is shot on the ${projectName} project`);
            await page.setViewportSize(size);
            await guardReadOnly(page);
        });

        test(`${kind} Thoughts tab edits inline`, async ({ page }) => {
            await open(page, `/projects/${PROJECT_ID}?tab=thoughts`);
            const tabs = page.getByRole('navigation', { name: 'Project tabs' });
            for (const name of ['Overview', "To-do's", 'Thoughts']) {
                await expect(tabs.getByRole('button', { name })).toBeVisible();
            }
            await expect(page.getByRole('textbox', { name: 'Project thoughts' })).toHaveValue(THOUGHTS_TEXT);
            await page.waitForLoadState('networkidle');
            await shot(page, 'thoughts', kind);
        });

        test(`${kind} linked to-do shows in its sequence and in Frontier`, async ({ page }) => {
            const url = kind === 'phone'
                ? `/projects/${PROJECT_ID}?sequence=${FRONTIER_ID}`
                : `/projects/${PROJECT_ID}?tab=todos`;
            await open(page, url);
            await expect(page.getByText(LINKED_TODO).first()).toBeVisible();
            if (kind === 'phone') {
                // The Frontier is the open sequence, listing the to-do linked in from Shed walls.
                await expect(page.getByRole('heading', { name: 'Frontier', level: 2 })).toBeVisible();
                await expect(page.getByRole('heading', { name: 'Shed walls', level: 2 })).toHaveCount(0);
                await expect(page.getByText('Cut the studs')).toHaveCount(0);
            }
            if (kind === 'desktop') {
                // Its own sequence and the Frontier each list it.
                await expect(page.getByText(LINKED_TODO)).toHaveCount(2);
                await expect(page.getByText('Cut the studs')).toBeVisible();
            }
            await page.waitForLoadState('networkidle');
            await shot(page, 'frontier', kind);
        });

        test(`${kind} Overview Frontier card lists the linked to-do`, async ({ page }) => {
            await open(page, `/projects/${PROJECT_ID}?tab=overview`);
            const card = page.getByRole('region', { name: "Frontier to-do's" });
            await expect(card.getByText(LINKED_TODO)).toBeVisible();
            await page.waitForLoadState('networkidle');
            await shot(page, 'overview', kind);
        });
    });
}
