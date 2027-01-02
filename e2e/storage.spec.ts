import { expect, Page, test } from '@playwright/test';
import { holdToasts, tiltedLevel, watchErrors } from './helpers';

// Storage that refuses every save once the test sets window.__storageFull.
const fillableStorage = (page: Page) =>
    page.addInitScript(() => {
        const setItem = Storage.prototype.setItem;
        Storage.prototype.setItem = function (key: string, value: string) {
            if ((window as any).__storageFull) {
                const error = new Error('The quota has been exceeded.');
                error.name = 'QuotaExceededError';
                throw error;
            }

            return setItem.call(this, key, value);
        };
    });

// When storage is full, the change that didn't fit is dropped and the
// person is told. Everything saved before stays.
test('a save that does not fit shows a message and keeps other data', async ({
    page,
}) => {
    await fillableStorage(page);
    const errors = watchErrors(page);
    await page.goto('/timer');
    await page.evaluate(() => {
        localStorage.setItem('kept', 'saved earlier');
        (window as any).__storageFull = true;
    });

    // Look for the message right away. It's gone after 3 seconds, and a click
    // can take that long on a busy computer.
    await page.getByRole('button', { name: '1 min' }).click();
    await expect(page.getByText('Not saved: storage is full')).toBeVisible();
    await page.getByRole('button', { name: 'Start' }).click();
    // The timer still runs; it just won't survive a reload.
    await expect(page.getByRole('timer')).toHaveText(/0:5\d/);
    expect(await page.evaluate(() => localStorage.getItem('kept'))).toBe(
        'saved earlier'
    );
    errors.expectNone();
});

// Regression test: it said "Zero saved for this mode" even when it wasn't.
test('the level only says its zero was saved when it was', async ({
    page,
    browserName,
}) => {
    test.skip(
        browserName === 'webkit',
        'WebKit has no DeviceOrientationEvent constructor on desktop'
    );
    await fillableStorage(page);
    await tiltedLevel(page);
    await page.goto('/level');
    await holdToasts(page);
    const degrees = page.locator('level-app .degrees');
    // The Level keeps the screen on, and some browsers say so.
    const toasts = page
        .locator('.toast')
        .filter({ hasNotText: 'Keeping Screen On' });
    const setZero = page.getByRole('button', { name: 'Set zero here' });
    const clearZero = page.getByRole('button', { name: 'Clear zero' });
    const clearToasts = () =>
        toasts.evaluateAll((all) => all.forEach((toast) => toast.remove()));
    const saved = () =>
        page.evaluate(() => localStorage.getItem('level.offsets'));
    await expect(degrees).toHaveText('2.0°');

    await setZero.click();
    await expect(toasts).toHaveText(['Zero saved for this mode']);
    await expect(degrees).toHaveText('0.0°');
    await clearToasts();
    await clearZero.click();
    await expect(toasts).toHaveText(['Zero cleared']);
    await expect(degrees).toHaveText('2.0°');
    await clearToasts();
    const before = await saved();

    await page.evaluate(() => ((window as any).__storageFull = true));

    // The app only mentions full storage once every 10 seconds, but each
    // press still gets an answer.
    for (let i = 0; i < 2; i++) {
        await setZero.click();
        await expect(toasts).toHaveText(['Not saved: storage is full']);
        await clearToasts();
    }

    // It still works until the screen closes.
    await expect(degrees).toHaveText('0.0°');
    await clearZero.click();
    await expect(toasts).toHaveText(['Not saved: storage is full']);
    await expect(degrees).toHaveText('2.0°');
    expect(await saved()).toBe(before);
});

// It said "Not saved" and "Preferences Reset" at the same time.
test('resetting preferences works when storage is full', async ({ page }) => {
    await fillableStorage(page);
    await page.addInitScript(() =>
        localStorage.setItem('barcodeEngine', JSON.stringify([1, 'Z_BAR']))
    );
    await page.goto('/info');
    const reset = page.getByText('Reset Preferences');
    await expect(reset).toBeVisible();
    await holdToasts(page);
    await page.evaluate(() => ((window as any).__storageFull = true));
    // Not click(): rows above it can appear late and move it between the press
    // and the release, and then nothing is clicked.
    await reset.dispatchEvent('click');
    await expect(page.locator('.toast')).toHaveText(['Preferences Reset']);
    expect(
        await page.evaluate(() => localStorage.getItem('barcodeEngine'))
    ).toBeNull();
});
