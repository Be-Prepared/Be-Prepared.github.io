import { expect, Page, test } from '@playwright/test';
import { fakeClipboard, watchErrors } from './helpers';

// Short messages at the top of the screen, often the only sign that a button
// worked. The Copy URL button on the Info screen is an easy way to get one.
const container = (page: Page) => page.locator('.toast-container');
const toasts = (page: Page) => page.locator('.toast');

// Toasts normally go away by themselves. Stop them one second in, when they're
// fully shown, so a busy computer can't be too slow to see one.
const holdToasts = (page: Page) =>
    page.addStyleTag({
        content: `.toast {
            animation-delay: -1s !important;
            animation-play-state: paused !important;
        }`,
    });

async function openInfo(page: Page) {
    await fakeClipboard(page);
    await page.goto('/info');
    await expect(page.getByRole('button', { name: 'Copy URL' })).toBeVisible();
    await holdToasts(page);
}

// Screen readers only announce text added to a live region they already know
// about, so it has to be there before the first toast and stay afterwards.
test('toasts are added to a live region that is always there', async ({ page }) => {
    const errors = watchErrors(page);
    await openInfo(page);
    await expect(container(page)).toHaveCount(1);
    await expect(container(page)).toBeEmpty();
    await expect(container(page)).toHaveRole('status');
    // Without this, a second toast reads the first one again.
    await expect(container(page)).toHaveAttribute('aria-atomic', 'false');
    const region = await container(page).elementHandle();

    for (let i = 0; i < 2; i++) {
        await page.getByRole('button', { name: 'Copy URL' }).click();
        await expect(container(page)).toMatchAriaSnapshot('- status: Website Copied!');
        // Skip to the end of its 3 seconds.
        await toasts(page).evaluate((toast) => toast.getAnimations()[0].finish());
        await expect(toasts(page)).toHaveCount(0);
        expect(await region!.evaluate((element) => element.isConnected)).toBe(true);
        await expect(container(page)).toHaveCount(1);
    }

    errors.expectNone();
});

test('quick taps show one toast, which starts over each time', async ({ page }) => {
    await openInfo(page);
    const copy = page.getByRole('button', { name: 'Copy URL' });
    const seen = await copy.evaluate(async (button) => {
        const region = document.querySelector('.toast-container')!;
        const toasts = new Set<Element>();
        let most = 0;

        for (let i = 0; i < 12; i++) {
            (button as HTMLElement).click();
            await new Promise((resolve) => setTimeout(resolve, 30));
            most = Math.max(most, region.children.length);
            toasts.add(region.lastElementChild!);
        }

        return { different: toasts.size, most, text: region.textContent };
    });
    // Each tap adds a new one, which is what makes screen readers say it again.
    // (Orca skips some repeats in Chromium anyway.)
    expect(seen).toEqual({ different: 12, most: 1, text: 'Website Copied!' });
});

// Saving can fail and say so just before a "saved" message.
test('a different message does not hide the one before', async ({ page }) => {
    await openInfo(page);
    const copy = page.getByRole('button', { name: 'Copy URL' });
    await copy.click();
    await expect(toasts(page)).toHaveText('Website Copied!');
    await page.evaluate(() => {
        Clipboard.prototype.writeText = () => Promise.reject(new Error('blocked'));
    });
    await copy.click();
    await expect(toasts(page)).toHaveText(['Website Copied!', "Couldn't copy"]);
});

test('a message is shown as plain text, never as HTML', async ({ page }) => {
    await page.route('**/assets/*.js', async (route) => {
        const response = await route.fetch();
        const body = (await response.text()).replace(
            'Website Copied!',
            '<b>Website</b> Copied!'
        );
        await route.fulfill({ response, body });
    });
    await openInfo(page);
    await page.getByRole('button', { name: 'Copy URL' }).click();
    await expect(toasts(page)).toHaveText('<b>Website</b> Copied!');
});

test('a message shows on top of the Nightstand screen', async ({ page }) => {
    await page.addInitScript(() => {
        Object.defineProperty(navigator, 'wakeLock', {
            configurable: true,
            value: { request: async () => ({ release: async () => {} }) },
        });
    });
    await page.goto('/alarm-clock');
    await holdToasts(page);
    await page.getByRole('button', { name: 'Nightstand mode' }).click();
    await expect(page.locator('.nightstand')).toBeVisible();
    await expect(toasts(page)).toHaveText('Keeping Screen On');
    const onTop = await toasts(page).evaluate((toast) => {
        // Taps go through toasts, and so would this check.
        (toast as HTMLElement).style.pointerEvents = 'auto';
        const box = toast.getBoundingClientRect();

        return document.elementFromPoint(
            box.x + box.width / 2,
            box.y + box.height / 2
        )!.className;
    });
    expect(onTop).toBe('toast');
});

test.describe('in French, which has the longest message', () => {
    test.use({ locale: 'fr-FR', viewport: { width: 320, height: 568 } });

    test('a long message fits on a narrow phone', async ({ page }) => {
        await page.addInitScript(() => {
            Permissions.prototype.query = async () =>
                ({ state: 'denied', onchange: null }) as any;
        });
        await page.goto('/sun-moon');
        await holdToasts(page);
        // Shorthand needs the location, which is blocked.
        const input = page.locator('sun-moon-app pretty-input input').first();
        await input.fill('CWC8+R9');
        await input.blur();
        await expect(toasts(page)).toContainText('La forme abrégée');
        const box = (await toasts(page).boundingBox())!;
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(320);
        // The text isn't cut off inside the toast either.
        expect(
            await toasts(page).evaluate((toast) => toast.scrollWidth - toast.clientWidth)
        ).toBeLessThanOrEqual(0);
    });
});
