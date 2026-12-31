import { expect, Page, test } from '@playwright/test';
import {
    blockedClipboard,
    expectNoHorizontalScroll,
    fakeClipboard,
    fakeNfc,
    leaveAndReturn,
    pictureCamera,
    watchErrors,
} from './helpers';
import { QrService } from '../src/services/qr.service';

// Phones open links from an installed app on top of the app, so scanned
// links can also be copied and pasted into any browser.
const qr = new QrService();
const copied = (page: Page) => page.evaluate(() => (window as any).__copied);

// Shows a code to the scanner and waits for the result. The first read waits
// for the WASM reader to load.
async function scan(page: Page, text: string) {
    await pictureCamera(page);
    await page.goto('/barcode-reader');
    await expect(page.locator('barcode-reader-app video')).toBeVisible();
    await page.evaluate((svg) => (window as any).__show(svg), qr.svg(text, 'M'));
    const result = page.locator('barcode-reader-app .result');
    await expect(result).toContainText(text, { timeout: 20000 });

    return result;
}

test('a scanned link can be copied', async ({ page }) => {
    const link = 'https://example.com/a?b=1&c=%20d#e';
    const errors = watchErrors(page);
    await fakeClipboard(page);
    const result = await scan(page, link);
    await result.getByRole('button', { name: 'Copy Link' }).click();
    await expect(page.locator('.toast')).toHaveText('Copied');
    expect(await copied(page)).toEqual([link]);
    // The result stays, so the link can still be opened.
    await expect(result).toContainText(link);
    await expect(result.getByRole('link')).toHaveAttribute('target', '_blank');
    errors.expectNone();
});

test('says so when a link could not be copied', async ({ page }) => {
    const errors = watchErrors(page);
    await blockedClipboard(page);
    const result = await scan(page, 'https://example.com/');
    await result.getByRole('button', { name: 'Copy Link' }).click();
    await expect(page.locator('.toast')).toHaveText("Couldn't copy");
    errors.expectNone();
});

// Line breaks don't show on the screen, and pasting them can run commands.
test('copies the address a tap would open, without hidden line breaks', async ({ page }) => {
    await fakeClipboard(page);
    const result = await scan(page, 'https://example.com/\nrun this\n');
    await result.getByRole('button', { name: 'Copy Link' }).click();
    await expect(page.locator('.toast')).toHaveText('Copied');
    const address = await result
        .getByRole('link')
        .evaluate((link) => (link as HTMLAnchorElement).href);
    expect(address).toBe('https://example.com/run%20this');
    expect(await copied(page)).toEqual([address]);
});

test('scanned text that is not a link has no copy button', async ({ page }) => {
    await fakeClipboard(page);
    const result = await scan(page, 'just some text');
    await expect(result.getByRole('button', { name: 'Scan Again' })).toBeVisible();
    await expect(result.getByRole('button', { name: 'Copy Link' })).toHaveCount(0);
});

test('the website can be copied from the Info screen', async ({ page }) => {
    await fakeClipboard(page);
    await page.goto('/info');
    await page.getByRole('button', { name: 'Copy URL' }).click();
    await expect(page.locator('.toast')).toHaveText('Website Copied!');
    expect(await copied(page)).toEqual(['https://be-prepared.github.io/']);
});

test('a link on an NFC tag can be copied', async ({ page }) => {
    const long = `https://example.com/${'long'.repeat(40)}`;
    const errors = watchErrors(page);
    await page.setViewportSize({ width: 320, height: 568 });
    await fakeClipboard(page);
    await fakeNfc(page);
    await page.goto('/nfc');
    await expect(page.locator('nfc-scan-result')).toContainText('Scanning');
    await page.evaluate(
        (records) => (window as any).__tag(records),
        [
            { recordType: 'text', text: 'just some text' },
            { recordType: 'url', text: 'https://example.com/first' },
            { recordType: 'url', text: long },
        ]
    );
    // One for each link, none for the text.
    const buttons = page.getByRole('button', { name: 'Copy Link' });
    await expect(buttons).toHaveCount(2);
    await buttons.nth(1).click();
    await expect(page.locator('.toast')).toHaveText('Copied');
    expect(await copied(page)).toEqual([long]);
    await expectNoHorizontalScroll(page);
    errors.expectNone();
});

// Pasting a link means leaving the app, which restarts the NFC reader.
test('an NFC tag is still shown after switching apps', async ({ page }) => {
    await fakeNfc(page);
    await page.goto('/nfc');
    const result = page.locator('nfc-scan-result');
    await expect(result).toContainText('Scanning');
    await page.evaluate(() =>
        (window as any).__tag([{ recordType: 'url', text: 'https://example.com/first' }])
    );
    await expect(result).toContainText('https://example.com/first');

    await leaveAndReturn(page);
    // Twice: once at the start, and again after coming back.
    await expect.poll(() => page.evaluate(() => (window as any).__scans)).toBe(2);
    await expect(result).toContainText('https://example.com/first');

    // And it reads the next one.
    await page.evaluate(() =>
        (window as any).__tag([{ recordType: 'url', text: 'https://example.com/second' }])
    );
    await expect(result).toContainText('https://example.com/second');
    await expect(result).not.toContainText('https://example.com/first');
});
