'use strict';

const path = require('path');
const { test, expect } = require('@playwright/test');
const { horizontalOverflow } = require('./checks');
const { SIZES, shotsInto, openBody, cardNamed, bodyOverview } = require('./bodySupport');

const shot = shotsInto(path.join('.handoffs', 'renders', 'IDEA-0046', 'P1'));
// Dialogs and the label are placed against the window, so shots show just the window.
const WINDOW_ONLY = { fullPage: false };
const EDITED_CARD = 'Row';
// The fill the form's diagram gives each role.
const FILLS = { main: '1', secondary: '0.4', '': '0' };
// A tap flashes a box over the shape, which would be mistaken for a mark on the diagram.
const TAP_FLASH_MS = 600;

const isPhone = (testInfo) => SIZES[testInfo.project.name].kind === 'phone';

const shapesOf = (scope, area) => scope.locator(`g[data-area="${area}"]`);

const press = (testInfo, target) => (isPhone(testInfo) ? target.tap() : target.click());

const label = (page) => page.locator('.body-hover-label');

// Clears what the last press left behind: the hover label on desktop, the flash on a phone.
const settle = (page, testInfo) =>
    (isPhone(testInfo) ? page.waitForTimeout(TAP_FLASH_MS) : page.mouse.move(0, 0));

const openNewCard = async (page) => {
    await openBody(page);
    await page.getByRole('button', { name: 'New card' }).click();
    const dialog = page.getByRole('dialog', { name: 'New card' });
    await expect(dialog).toBeVisible();
    return dialog;
};

// Every shape of the muscle shows the fill and the outline its role calls for.
const expectDiagramRole = async (dialog, area, role) => {
    const shapes = shapesOf(dialog, area);
    const count = await shapes.count();
    for (let index = 0; index < count; index += 1) {
        await expect(shapes.nth(index).locator('.body-fill')).toHaveAttribute('fill-opacity', FILLS[role]);
    }
    for (const outline of ['main', 'secondary']) {
        await expect(dialog.locator(`.body-outline--${outline}`)).toHaveCount(outline === role ? count : 0);
    }
};

const expectNothingSideways = async (page, dialog) => {
    expect(await horizontalOverflow(page)).toEqual([]);
    if (!dialog) return;
    expect(await dialog.evaluate((panel) => panel.scrollWidth - panel.clientWidth)).toBeLessThanOrEqual(0);
};

const expectLabelWithin = async (page, bounds) => {
    const box = await label(page).boundingBox();
    expect(box.x).toBeGreaterThanOrEqual(bounds.x);
    expect(box.y).toBeGreaterThanOrEqual(bounds.y);
    expect(box.x + box.width).toBeLessThanOrEqual(bounds.x + bounds.width);
    expect(box.y + box.height).toBeLessThanOrEqual(bounds.y + bounds.height);
};

// The label must not take the pointer from whatever lies beneath it.
const expectClicksPassThrough = async (page) => {
    const isOnTop = await label(page).evaluate((element) => {
        const { left, top, width, height } = element.getBoundingClientRect();
        return document.elementFromPoint(left + width / 2, top + height / 2) === element;
    });
    expect(isOnTop).toBe(false);
};

test.describe('body picking and hover', () => {
    // These states need the seeded cards, so never against a live site.
    test.skip(!!process.env.VISUAL_BASE_URL, 'Body states need the local seed');

    test.beforeEach(async ({ page }, testInfo) => {
        const size = SIZES[testInfo.project.name];
        test.skip(!size, 'Shot on the iphone and desktop projects only');
        await page.setViewportSize(size.viewport);
    });

    test('body form diagram and selects stay in step', async ({ page }, testInfo) => {
        const dialog = await openNewCard(page);
        const select = dialog.getByLabel('Chest');

        for (const role of ['main', 'secondary', '']) {
            await press(testInfo, shapesOf(dialog, 'chest').first());
            await expect(select).toHaveValue(role);
            await expectDiagramRole(dialog, 'chest', role);
        }
        for (const role of ['secondary', 'main', '']) {
            await select.selectOption(role);
            await expectDiagramRole(dialog, 'chest', role);
        }
    });

    test('body diagram picks reach Save', async ({ page }, testInfo) => {
        let sent;
        // Answered here, because the API cannot delete a card.
        await page.route('**/body/cards', (route) => {
            if (route.request().method() !== 'POST') return route.continue();
            sent = route.request().postDataJSON();
            return route.fulfill({ status: 500, json: { error: 'Not saved' } });
        });
        const dialog = await openNewCard(page);
        await dialog.getByLabel('Name').fill('Farmer carry');

        await press(testInfo, shapesOf(dialog, 'chest').first());
        await press(testInfo, shapesOf(dialog, 'biceps').first());
        await press(testInfo, shapesOf(dialog, 'biceps').first());
        await dialog.getByRole('button', { name: 'Save' }).click();

        await expect(dialog.getByText('Not saved')).toBeVisible();
        expect(sent).toEqual({ name: 'Farmer carry', measure: 'reps', main: ['chest'], secondary: ['biceps'] });
    });

    test('body new card form shows its picks', async ({ page }, testInfo) => {
        const { kind } = SIZES[testInfo.project.name];
        const dialog = await openNewCard(page);
        await dialog.getByLabel('Name').fill('Farmer carry');

        await press(testInfo, shapesOf(dialog, 'forearms').first());
        await press(testInfo, shapesOf(dialog, 'trapezius').first());
        await press(testInfo, shapesOf(dialog, 'trapezius').first());

        await expect(dialog.getByLabel('Forearms')).toHaveValue('main');
        await expect(dialog.getByLabel('Trapezius')).toHaveValue('secondary');
        await expect(dialog.getByText('Pick once for main, twice for secondary.')).toBeVisible();
        await settle(page, testInfo);
        await shot(page, 'form-new', kind, WINDOW_ONLY);
        if (kind !== 'phone') return;
        await dialog.getByLabel('Forearms').evaluate((select) => select.scrollIntoView({ block: 'end' }));
        await shot(page, 'form-new-end', kind, WINDOW_ONLY);
    });

    test('body edit form shows the card picks', async ({ page, request }, testInfo) => {
        const { kind } = SIZES[testInfo.project.name];
        const { areas, cards } = await bodyOverview(request);
        const card = cards.find(({ name }) => name === EDITED_CARD);
        await openBody(page);
        await cardNamed(page, EDITED_CARD).getByRole('button', { name: 'Edit' }).click();
        const dialog = page.getByRole('dialog', { name: `Edit ${EDITED_CARD}` });

        for (const { area, name } of areas) {
            const role = ['main', 'secondary'].find((candidate) => card[candidate].includes(area)) ?? '';
            await expect(dialog.getByLabel(name, { exact: true })).toHaveValue(role);
            const fill = shapesOf(dialog, area).first().locator('.body-fill');
            await expect(fill).toHaveAttribute('fill-opacity', FILLS[role]);
        }
        await shot(page, 'form-edit', kind, WINDOW_ONLY);
        if (kind !== 'phone') return;
        await dialog.getByLabel('Forearms').evaluate((select) => select.scrollIntoView({ block: 'end' }));
        await shot(page, 'form-edit-end', kind, WINDOW_ONLY);
    });

    test.describe('on desktop', () => {
        test.beforeEach(({}, testInfo) => {
            test.skip(isPhone(testInfo), 'Phones have no hover');
        });

        test('body page hover names the muscle and highlights all of it', async ({ page }) => {
            await openBody(page);
            const triceps = shapesOf(page, 'triceps');

            await triceps.first().hover();

            await expect(label(page)).toHaveText('Triceps');
            await expect(page.locator('.body-highlight')).toHaveCount(await triceps.count());
            await shot(page, 'hover-page', 'desktop', WINDOW_ONLY);

            await expectClicksPassThrough(page);
            await triceps.first().click();
            await expect(page.getByRole('heading', { name: 'Triceps' })).toBeVisible();
            await expect(label(page)).toHaveText('Triceps');
        });

        test('body form hover adds the role to the name', async ({ page }) => {
            const dialog = await openNewCard(page);
            const biceps = shapesOf(dialog, 'biceps');
            await shapesOf(dialog, 'trapezius').first().click();
            await shapesOf(dialog, 'trapezius').first().click();

            await biceps.first().click();

            await expect(label(page)).toHaveText('Biceps, main');
            await expect(dialog.locator('.body-highlight')).toHaveCount(await biceps.count());
            await expectClicksPassThrough(page);
            await shot(page, 'hover-form', 'desktop', WINDOW_ONLY);

            await biceps.first().click();
            await expect(label(page)).toHaveText('Biceps, secondary');
        });

        test('body hover label stays inside the window and dialog over the forearms', async ({ page }) => {
            const window = { x: 0, y: 0, ...page.viewportSize() };
            await openBody(page);
            const onPage = shapesOf(page, 'forearms');
            for (let index = 0; index < await onPage.count(); index += 1) {
                await onPage.nth(index).hover();
                await expect(label(page)).toHaveText('Forearms');
                await expectLabelWithin(page, window);
            }

            await page.getByRole('button', { name: 'New card' }).click();
            const dialog = page.getByRole('dialog', { name: 'New card' });
            const inForm = shapesOf(dialog, 'forearms');
            for (let index = 0; index < await inForm.count(); index += 1) {
                await inForm.nth(index).hover();
                await expect(label(page)).toHaveText('Forearms');
                await expectLabelWithin(page, window);
                await expectLabelWithin(page, await dialog.boundingBox());
            }
        });

        test('body parts that are not tracked show no label', async ({ page }) => {
            await openBody(page);
            await shapesOf(page, 'chest').first().hover();
            await expect(label(page)).toHaveCount(1);

            const head = page.locator('.body-figures g:not([data-area])').filter({
                has: page.locator('polygon[points^="424 29"]'),
            });
            await head.hover();

            await expect(label(page)).toHaveCount(0);
        });
    });

    test.describe('on a phone', () => {
        test.beforeEach(({}, testInfo) => {
            test.skip(!isPhone(testInfo), 'Taps are a phone matter');
        });

        test('body page tap picks the muscle without a hover label', async ({ page }, testInfo) => {
            await openBody(page);

            await shapesOf(page, 'abductors').first().tap();

            await expect(page.getByRole('heading', { name: 'Abductors' })).toBeVisible();
            await expect(label(page)).toHaveCount(0);
            await expectNothingSideways(page);
            await settle(page, testInfo);
            await shot(page, 'hover-page', 'phone', WINDOW_ONLY);
        });

        test('body form tap names the muscle and its role with Save in view', async ({ page }, testInfo) => {
            const dialog = await openNewCard(page);

            await shapesOf(dialog, 'abductors').first().tap();

            await expect(dialog.getByRole('status')).toHaveText('Abductors, main');
            await expect(label(page)).toHaveCount(0);
            await expect(dialog.getByRole('button', { name: 'Save' })).toBeInViewport({ ratio: 1 });
            expect(await dialog.evaluate((panel) => panel.scrollTop)).toBe(0);
            await expectNothingSideways(page, dialog);
            await settle(page, testInfo);
            await shot(page, 'hover-form', 'phone', WINDOW_ONLY);
        });

        // Headless browsers don't reproduce iOS double-tap zoom, so the computed value stands in for it.
        test('body double tap picks secondary and cannot zoom the page', async ({ page }) => {
            await openBody(page);
            await expect(page.locator('.body-figures')).toHaveCSS('touch-action', 'manipulation');

            const dialog = await openNewCard(page);
            await expect(dialog.locator('.body-figures')).toHaveCSS('touch-action', 'manipulation');
            const chest = shapesOf(dialog, 'chest').first();
            await chest.tap();
            await chest.tap();

            await expect(dialog.getByLabel('Chest')).toHaveValue('secondary');
        });
    });
});
