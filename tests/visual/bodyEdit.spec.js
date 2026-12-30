'use strict';

const path = require('path');
const { test, expect } = require('@playwright/test');
const { dataOf } = require('../e2e/helpers');
const { apiUrl } = require('./session');
const {
    SIZES, shotsInto, openBody, cardNamed, authHeaders, bodyOverview, unlogCard,
} = require('./bodySupport');

const shot = shotsInto(path.join('.handoffs', 'renders', 'IDEA-0045', 'P3'));
// Unlogged in the seed, so whatever a test adds to it can simply be deleted.
const UNLOGGED_CARD = 'Calf raise';
// Logged yesterday in the seed, so its muscles are bright.
const BRIGHT_CARD = 'Row';
const HALF_FADED_DAYS = 6;
const OLDER_DAYS = 9;
const EDITED_DAYS = 3;

const daysBefore = (today, days) => {
    const date = new Date(`${today}T00:00:00Z`);
    date.setUTCDate(date.getUTCDate() - days);
    return date.toISOString().slice(0, 10);
};

// How brightly each shape of the body is filled, in drawing order.
const fills = (page) =>
    page.locator('.body-fill').evaluateAll((shapes) => shapes.map((shape) => shape.getAttribute('fill-opacity')));

const changedFills = (before, after) => after.filter((level, index) => level !== before[index]);

const openHistory = async (page, name) => {
    await cardNamed(page, name).getByRole('button', { name: 'History' }).click();
    const dialog = page.getByRole('dialog', { name: `History: ${name}` });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText('Loading entries...')).toBeHidden();
    return dialog;
};

const closeDialog = async (page) => {
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toBeHidden();
    await page.evaluate(() => window.scrollTo(0, 0));
};

// The card form scrolls inside its pop-up on a phone, so one shot cannot hold every muscle.
const shotFormEnd = async (page, dialog, state, kind) => {
    if (kind !== 'phone') return;
    // Save is pinned, so it is the last select that marks the end. Its scroll margin clears the footer.
    await dialog.getByRole('combobox').last().evaluate((select) => select.scrollIntoView({ block: 'end' }));
    await shot(page, `${state}-end`, kind);
};

test.describe('body editing states', () => {
    // These states need the seeded cards and write to them, so never against a live site.
    test.skip(!!process.env.VISUAL_BASE_URL, 'Body states need the local seed');

    test.beforeEach(async ({ page }, testInfo) => {
        const size = SIZES[testInfo.project.name];
        test.skip(!size, 'Shot on the iphone and desktop projects only');
        await page.setViewportSize(size.viewport);
    });

    test.describe('entries', () => {
        test.afterEach(async ({ request }, testInfo) => {
            if (SIZES[testInfo.project.name]) await unlogCard(request, UNLOGGED_CARD);
        });

        test('body follows an entry back-dated through History', async ({ page, request }, testInfo) => {
            const { kind } = SIZES[testInfo.project.name];
            const { today } = await bodyOverview(request);
            await openBody(page);
            const before = await fills(page);

            const dialog = await openHistory(page, UNLOGGED_CARD);
            await dialog.getByRole('button', { name: 'Add entry' }).click();
            await dialog.getByLabel('Sets').fill('3');
            await dialog.getByLabel('Reps').fill('20');
            await dialog.getByLabel('Date').fill(daysBefore(today, HALF_FADED_DAYS));
            await dialog.getByRole('button', { name: 'Save' }).click();
            await expect(dialog.locator('.body-entry')).toHaveCount(1);
            await closeDialog(page);

            const card = cardNamed(page, UNLOGGED_CARD);
            await expect(card).toContainText('6 days ago');
            await expect(card).toContainText('3 x 20 reps');
            await expect.poll(async () => [...new Set(changedFills(before, await fills(page)))]).toEqual(['0.5']);
            await shot(page, 'backdated', kind);
        });

        test('body follows an entry edited and then deleted', async ({ page, request }, testInfo) => {
            const { kind } = SIZES[testInfo.project.name];
            const { today, cards } = await bodyOverview(request);
            const { id } = cards.find((card) => card.name === UNLOGGED_CARD);
            for (const [days, amount] of [[OLDER_DAYS, 15], [HALF_FADED_DAYS, 20]]) {
                await dataOf(await request.post(`${apiUrl()}/body/cards/${id}/entries`, {
                    headers: authHeaders(),
                    data: { sets: 3, amount, on: daysBefore(today, days) },
                }));
            }
            await openBody(page);
            const card = cardNamed(page, UNLOGGED_CARD);
            const halfFaded = await fills(page);

            const dialog = await openHistory(page, UNLOGGED_CARD);
            const entries = dialog.locator('.body-entry');
            await expect(entries).toHaveCount(2);
            await shot(page, 'history', kind);

            await entries.first().getByRole('button', { name: 'Edit' }).click();
            await expect(dialog.getByLabel('Date')).toHaveValue(daysBefore(today, HALF_FADED_DAYS));
            await shot(page, 'entry-edit', kind);

            await dialog.getByLabel('Reps').fill('25');
            await dialog.getByLabel('Date').fill(daysBefore(today, EDITED_DAYS));
            await dialog.getByRole('button', { name: 'Save' }).click();
            await expect(entries.first()).toContainText('3 x 25 reps');
            await expect(card).toContainText('3 days ago');
            await expect(card).toContainText('3 x 25 reps');
            await expect.poll(async () => changedFills(halfFaded, await fills(page)).length).toBeGreaterThan(0);

            page.once('dialog', (confirm) => confirm.accept());
            await entries.first().getByRole('button', { name: 'Delete' }).click();
            await expect(entries).toHaveCount(1);
            await expect(dialog.locator(':focus')).toHaveCount(1);
            await expect(card).toContainText('9 days ago');
            await expect(card).toContainText('3 x 15 reps');
            // Nine days of the ten leaves one eighth of the brightness.
            await expect.poll(async () => [...new Set(changedFills(halfFaded, await fills(page)))])
                .toEqual(['0.125']);
        });
    });

    test('body history keeps keyboard focus in the pop-up', async ({ page, request }) => {
        const { cards } = await bodyOverview(request);
        const { id } = cards.find((card) => card.name === BRIGHT_CARD);
        // Refused here, so the seed stays as it is.
        await page.route(`**/body/cards/${id}/entries`, (route) => (route.request().method() === 'POST'
            ? route.fulfill({ status: 500, json: { error: 'Not saved' } })
            : route.continue()));
        await openBody(page);
        const opener = cardNamed(page, BRIGHT_CARD).getByRole('button', { name: 'History' });
        const dialog = page.getByRole('dialog');
        const focused = dialog.locator(':focus');

        await openHistory(page, BRIGHT_CARD);
        await expect(focused).toHaveCount(1);
        await page.keyboard.press('Shift+Tab');
        await expect(dialog.getByRole('button', { name: 'Delete' }).last()).toBeFocused();
        await page.keyboard.press('Tab');
        await expect(focused).toHaveCount(1);

        await dialog.getByRole('button', { name: 'Add entry' }).click();
        await expect(dialog.getByLabel('Sets')).toBeFocused();
        // Twice, because the second refusal shows nothing new.
        for (let attempt = 0; attempt < 2; attempt += 1) {
            const refused = page.waitForResponse((response) => response.status() === 500);
            await dialog.getByRole('button', { name: 'Save' }).click();
            await refused;
            await expect(dialog.getByRole('button', { name: 'Save' })).toBeEnabled();
            await expect(focused).toHaveCount(1);
        }
        await dialog.getByRole('button', { name: 'Cancel' }).click();
        await expect(focused).toHaveCount(1);

        await page.keyboard.press('Escape');
        await expect(dialog).toBeHidden();
        await expect(opener).toBeFocused();
    });

    test('body log form says what is wrong with sets and reps', async ({ page }, testInfo) => {
        const { kind } = SIZES[testInfo.project.name];
        await openBody(page);

        await cardNamed(page, BRIGHT_CARD).getByRole('button', { name: 'Log' }).click();
        const dialog = page.getByRole('dialog', { name: `Log ${BRIGHT_CARD}` });
        await dialog.getByLabel('Sets').fill('0');
        await dialog.getByLabel('Reps').fill('ten');
        await dialog.getByRole('button', { name: 'Save' }).click();

        await expect(dialog.getByLabel('Sets')).toHaveAccessibleDescription('Sets must be a whole number from 1.');
        await expect(dialog.getByLabel('Reps')).toHaveAccessibleDescription('Reps must be a whole number from 1.');
        await shot(page, 'errors', kind);
    });

    test('body new card form picks a role per muscle', async ({ page }, testInfo) => {
        const { kind } = SIZES[testInfo.project.name];
        await openBody(page);

        await page.getByRole('button', { name: 'New card' }).click();
        const dialog = page.getByRole('dialog', { name: 'New card' });
        await dialog.getByLabel('Name').fill('Farmer carry');
        await dialog.getByLabel('Measure').selectOption('feet');
        await dialog.getByLabel('Forearms').selectOption('main');
        await dialog.getByLabel('Trapezius').selectOption('secondary');
        // Not saved: the API cannot delete a card.
        await shot(page, 'card-new', kind);
        await shotFormEnd(page, dialog, 'card-new', kind);
    });

    test('body edit card form starts from the card', async ({ page }, testInfo) => {
        const { kind } = SIZES[testInfo.project.name];
        await openBody(page);

        await cardNamed(page, BRIGHT_CARD).getByRole('button', { name: 'Edit' }).click();
        const dialog = page.getByRole('dialog', { name: `Edit ${BRIGHT_CARD}` });
        await expect(dialog.getByLabel('Name')).toHaveValue(BRIGHT_CARD);
        await expect(dialog.getByLabel('Upper back')).toHaveValue('main');
        await shot(page, 'card-edit', kind);
        await shotFormEnd(page, dialog, 'card-edit', kind);
    });

    test.describe('archiving', () => {
        test.afterEach(async ({ request }, testInfo) => {
            if (!SIZES[testInfo.project.name]) return;
            const { archived } = await bodyOverview(request);
            const card = archived.find((candidate) => candidate.name === BRIGHT_CARD);
            if (!card) return;
            await dataOf(await request.post(`${apiUrl()}/body/cards/${card.id}/restore`, { headers: authHeaders() }));
        });

        test('body keeps its muscles lit when a card is archived', async ({ page }, testInfo) => {
            const { kind } = SIZES[testInfo.project.name];
            await openBody(page);
            const before = await fills(page);
            expect(before).toContain('1');

            await cardNamed(page, BRIGHT_CARD).getByRole('button', { name: 'Edit' }).click();
            page.once('dialog', (confirm) => confirm.accept());
            await page.getByRole('dialog').getByRole('button', { name: 'Archive' }).click();
            await expect(page.getByRole('dialog')).toBeHidden();

            const row = page.locator('.body-archived li').filter({ hasText: BRIGHT_CARD });
            await expect(row.getByRole('button', { name: 'Restore' })).toBeVisible();
            await expect(row.getByRole('button', { name: 'History' })).toBeVisible();
            await expect(cardNamed(page, BRIGHT_CARD)).toHaveCount(0);
            expect(await fills(page)).toEqual(before);
            await page.evaluate(() => window.scrollTo(0, 0));
            await shot(page, 'archived', kind);
        });
    });

    test('body Track header links share one row', async ({ page }, testInfo) => {
        const { kind } = SIZES[testInfo.project.name];
        test.skip(kind !== 'phone', 'Only the phone width is tight enough to wrap');
        await page.goto('/track');
        const header = page.locator('.track-header');
        await expect(header.getByRole('link', { name: 'Body' })).toBeVisible();
        await page.waitForLoadState('networkidle');

        const boxes = [];
        for (const control of await header.locator('a, button').all()) boxes.push(await control.boundingBox());
        expect(boxes.length).toBeGreaterThan(1);
        // One row: every control starts above the point where any other ends.
        expect(Math.max(...boxes.map((box) => box.y)))
            .toBeLessThan(Math.min(...boxes.map((box) => box.y + box.height)));
        await shot(page, 'track', kind);
    });
});
