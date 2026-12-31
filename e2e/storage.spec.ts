import { expect, test } from '@playwright/test';
import { watchErrors } from './helpers';

// When storage is full, the change that didn't fit is dropped and the
// person is told. Everything saved before stays.
test('a save that does not fit shows a message and keeps other data', async ({
    page,
}) => {
    await page.addInitScript(() => {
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
