import { expect, test } from '@playwright/test';
import {
    expectNoHorizontalScroll,
    watchCspViolations,
    watchErrors,
} from './helpers';

test('home screen lists the tools', async ({ page }) => {
    const errors = watchErrors(page);
    await page.goto('/');
    await expect(page).toHaveTitle('Be Prepared');
    await expect(page.locator('app-index-tile').first()).toBeVisible();
    // Tools that need no hardware are always there.
    for (const label of ['Front Light', 'Large Text', 'Timer', 'Info']) {
        await expect(page.getByText(label, { exact: true })).toBeVisible();
    }

    await expectNoHorizontalScroll(page);
    errors.expectNone();
});

test('tapping a tile opens the tool and back returns home', async ({ page }) => {
    await page.goto('/');
    await page.getByText('Large Text', { exact: true }).click();
    await expect(page).toHaveURL(/\/large-text$/);
    await page.getByRole('button', { name: 'Back' }).click();
    await expect(page.locator('app-index-tile').first()).toBeVisible();
});

for (const scheme of ['light', 'dark'] as const) {
    test(`home screen looks right in ${scheme} mode`, async ({ page }) => {
        await page.emulateMedia({ colorScheme: scheme });
        await page.goto('/');
        // Icons load asynchronously.
        await expect(page.locator('app-index-tile svg').first()).toBeVisible();
        await page.waitForLoadState('networkidle');
        await expect(page).toHaveScreenshot(`home-${scheme}.png`, {
            fullPage: true,
        });
    });
}

test('long-press and drag moves the other tiles out of the way', async ({
    page,
}) => {
    await page.goto('/');
    const tiles = page.locator('app-index app-index-tile');
    await expect(tiles.first()).toBeVisible();
    const before = await tiles.evaluateAll((all) => all.map((t) => t.id));
    const source = tiles.nth(0);
    const target = tiles.nth(4);
    const bystander = tiles.nth(2);
    const sourceBox = (await source.boundingBox())!;
    const targetBox = (await target.boundingBox())!;
    const bystanderBefore = await bystander.boundingBox();

    await page.mouse.move(
        sourceBox.x + sourceBox.width / 2,
        sourceBox.y + sourceBox.height / 2
    );
    await page.mouse.down();
    // Hold still long enough for a long press.
    await page.waitForTimeout(700);
    await page.mouse.move(
        targetBox.x + targetBox.width / 2,
        targetBox.y + targetBox.height / 2,
        { steps: 8 }
    );

    // Mid-drag: the placeholder has moved to the target's slot, and the
    // tiles in between have each slid back one place to make room.
    await expect(source).toHaveClass(/placeholder/);
    await expect.poll(() => source.boundingBox()).toEqual(targetBox);
    await expect.poll(() => bystander.boundingBox()).not.toEqual(bystanderBefore);
    await expect.poll(() => tiles.nth(1).boundingBox()).toEqual(sourceBox);

    await page.mouse.up();
    const after = await tiles.evaluateAll((all) => all.map((t) => t.id));
    expect(after.indexOf(before[0])).toBe(4);
    // Dropping must not open the tool underneath.
    await expect(page).toHaveURL(/\/$/);

    // The order survives a reload.
    await page.reload();
    await expect(tiles.first()).toBeVisible();
    expect(await tiles.evaluateAll((all) => all.map((t) => t.id))).toEqual(after);
});

test('the debug console only runs the exact file it was pinned to', async ({
    page,
}) => {
    // Stand in for the CDN with a changed file. It must be refused, and the
    // app must still start.
    await page.route('**/cdn.jsdelivr.net/**', (route) =>
        route.fulfill({
            body: 'window.tampered = true; window.eruda = { init() {} };',
            contentType: 'application/javascript',
            headers: { 'access-control-allow-origin': '*' },
        })
    );
    // The Content Security Policy allows the pinned file; the hash is what
    // refuses this one.
    const violations = await watchCspViolations(page);
    await page.goto('/?eruda');
    await expect(page.locator('app-index-tile').first()).toBeVisible();
    expect(await page.evaluate(() => (window as any).tampered)).toBeUndefined();
    expect(violations).toEqual([]);
    const script = page.locator('script[src*="cdn.jsdelivr.net"]');
    await expect(script).toHaveAttribute('integrity', /^sha384-/);
    await expect(script).toHaveAttribute('src', /eruda@\d+\.\d+\.\d+\//);
});

test('the installed app is called Be Prepared', async ({ page, request }) => {
    await page.goto('/');
    const href = await page
        .locator('link[rel="manifest"]')
        .getAttribute('href');
    const manifest = await (await request.get(href!)).json();
    expect(manifest.name).toBe('Be Prepared');
    expect(manifest.short_name).toBe('Be Prepared');
    expect(manifest.name_localized.de.value).toBe('Allzeit bereit');
    expect(manifest.short_name_localized.de.value).toBe('Allzeit bereit');
});
