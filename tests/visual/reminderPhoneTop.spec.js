'use strict';

const fs = require('fs');
const path = require('path');
const { test, expect } = require('@playwright/test');
const { guardReadOnly, apiUrl } = require('./session');
const { CARD_COUNT, SENT_TRAY, buildReminders, buildWaiting } = require('./fixtures/busyReminders');

const RENDERS_DIR = path.join('.handoffs', 'renders', 'IDEA-0038', 'P2');
const DESKTOP = { width: 1440, height: 900 };
const PHONE = { width: 390, height: 844 };
const WAITING_CARDS = CARD_COUNT + 1;
const PHONE_CARDS_SHOWN = 3;
const HEADER_SLACK_PX = 4;
const PINNED_SLACK_PX = 1;
const SHOT_MARGIN_PX = 16;

const shotPath = (name) => {
    fs.mkdirSync(RENDERS_DIR, { recursive: true });
    return path.join(RENDERS_DIR, `${name}.png`);
};

const shot = (page, name) => page.screenshot({ path: shotPath(name) });

// Fixed data: 37 waiting cards and a tray Bourne has received.
const mockApi = async (page) => {
    const waiting = buildWaiting({ cardCount: WAITING_CARDS, tray: SENT_TRAY });
    const reminders = buildReminders();
    const isEndpoint = (name) => (url) => url.href.startsWith(`${apiUrl()}/${name}`);
    const fulfil = (route, data) => route.fulfill({ json: { success: true, data } });

    await page.route(isEndpoint('waiting'), (route) => (
        route.request().method() === 'GET' ? fulfil(route, waiting) : route.abort()
    ));
    await page.route(isEndpoint('reminders'), (route) => {
        if (route.request().method() !== 'GET') return route.abort();
        const status = new URL(route.request().url()).searchParams.get('status');
        return fulfil(route, { reminders: status === 'open' ? reminders : [] });
    });
};

const openPage = async (page, size) => {
    await page.setViewportSize(size);
    await guardReadOnly(page);
    await mockApi(page);
    await page.goto('/reminders');
    await page.getByRole('heading', { name: 'Reminders', level: 1 }).waitFor();
    await page.locator('.waiting-row--card').first().waitFor();
    await page.waitForLoadState('networkidle');
};

const settle = (page) => page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));

const scrollTo = async (page, fraction) => {
    await page.evaluate((f) => {
        const max = document.documentElement.scrollHeight - window.innerHeight;
        window.scrollTo(0, Math.round(max * f));
    }, fraction);
    await settle(page);
};

const expectInsideViewport = async (page, locator) => {
    const box = await locator.boundingBox();
    const viewport = page.viewportSize();
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(viewport.width);
};

test.describe('phone header, menu, lanes and waiting cards', () => {
    test('phone header, menu, sticky lanes and inline reply', async ({ page }, testInfo) => {
        test.skip(testInfo.project.name !== 'iphone', 'The phone header only shows on the phone');

        await openPage(page, PHONE);

        // One-line header: heading, More and + New share a top edge.
        const heading = await page.getByRole('heading', { name: 'Reminders', level: 1 }).boundingBox();
        const more = await page.getByRole('button', { name: 'More', exact: true }).boundingBox();
        const add = await page.getByRole('button', { name: '+ New', exact: true }).boundingBox();
        expect(Math.abs(more.y - add.y)).toBeLessThanOrEqual(HEADER_SLACK_PX);
        expect(Math.abs(heading.y + heading.height / 2 - (more.y + more.height / 2))).toBeLessThanOrEqual(HEADER_SLACK_PX);

        await expect(page.locator('.waiting-row--card')).toHaveCount(PHONE_CARDS_SHOWN);
        const seeAll = page.getByRole('button', { name: 'See all', exact: true });
        await expect(seeAll).toBeVisible();

        // Three cards and See all don't fit one 844px screen, so grow the
        // viewport just enough that the pinned bars sit below See all, shoot,
        // then go back to 390x844.
        const toggleBottom = await seeAll.evaluate((el) => el.getBoundingClientRect().bottom + window.scrollY);
        const barsHeight = await page.evaluate(() => {
            const tab = document.querySelector('.tab-bar');
            const tray = document.querySelector('.tray-bar');
            return (tab ? tab.offsetHeight : 0) + (tray ? tray.offsetHeight : 0);
        });
        await page.setViewportSize({ width: PHONE.width, height: Math.ceil(toggleBottom + SHOT_MARGIN_PX + barsHeight) });
        await settle(page);
        await shot(page, 'header-phone');
        await page.setViewportSize(PHONE);
        await settle(page);

        await page.getByRole('button', { name: 'More', exact: true }).click();
        const panel = page.locator('.reminders-menu-panel');
        await expect(panel).toBeVisible();
        await expectInsideViewport(page, panel);
        for (const name of ['Snoozed', 'History']) {
            await expect(panel.getByRole('button', { name, exact: true })).toBeVisible();
        }
        await expect(panel.getByRole('link', { name: 'Shortcuts', exact: true })).toBeVisible();
        await expect(panel.getByText('Notifications', { exact: false }).first()).toBeVisible();
        await expect(panel.locator('label', { hasText: /^Place/ }).locator('select')).toBeVisible();
        await expect(panel.locator('label', { hasText: /^Sort/ }).locator('select')).toBeVisible();
        for (const control of await panel.locator('button, a, select, p').all()) {
            await expectInsideViewport(page, control);
        }
        await shot(page, 'menu-phone');

        await page.keyboard.press('Escape');
        await expect(panel).toHaveCount(0);

        // Gates and Waiting sit above the lanes, so scroll halfway through the
        // lane list itself: past the switch, with lane cards still below it.
        const lanes = page.locator('.reminders-lane-switch');
        await lanes.evaluate((el) => {
            const switchTop = el.getBoundingClientRect().top + window.scrollY;
            const max = document.documentElement.scrollHeight - window.innerHeight;
            window.scrollTo(0, Math.round(switchTop + (max - switchTop) / 2));
        });
        await settle(page);
        expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
        const lanesBox = await lanes.boundingBox();
        expect(Math.abs(lanesBox.y)).toBeLessThanOrEqual(PINNED_SLACK_PX);
        const background = await lanes.evaluate((el) => getComputedStyle(el).backgroundColor);
        expect(background).not.toBe('rgba(0, 0, 0, 0)');
        expect(background).not.toBe('transparent');
        await shot(page, 'lanes-sticky-phone');

        await scrollTo(page, 0);
        const firstCard = page.locator('.waiting-row--card').first();
        await firstCard.getByRole('button', { name: 'Reply', exact: true }).click();
        await expect(firstCard.getByRole('button', { name: 'Add to tray', exact: true })).toBeVisible();
        // Bring the card to the top so the reply box clears the pinned bars.
        await firstCard.evaluate((el) => window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 16));
        await settle(page);
        const addBox = await firstCard.getByRole('button', { name: 'Add to tray', exact: true }).boundingBox();
        const trayTop = await page.locator('.tray-bar').evaluate((el) => el.getBoundingClientRect().top);
        expect(addBox.y + addBox.height).toBeLessThanOrEqual(trayTop);
        await shot(page, 'waiting-reply-phone');
    });

    test('desktop waiting cards answer inline', async ({ page }, testInfo) => {
        test.skip(testInfo.project.name !== 'desktop-1440', 'Desktop is shot on the desktop project');

        await openPage(page, DESKTOP);
        const firstCard = page.locator('.waiting-row--card').first();
        for (const name of ['Done', 'Reply', 'Later']) {
            await expect(firstCard.getByRole('button', { name, exact: true })).toBeVisible();
        }
        await expect(page.locator('.tab-bar')).toHaveCount(0);
        await shot(page, 'waiting-desktop');
    });
});
