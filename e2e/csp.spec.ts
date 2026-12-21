import { expect, Page, test } from '@playwright/test';
import { fakeCamera, pictureCamera, TOOLS, watchCspViolations } from './helpers';
import { QrService } from '../src/services/qr.service';

// The Content Security Policy must not block anything the app does. A
// working camera is faked so camera screens really show video.
for (const path of ['', ...TOOLS]) {
    test(`/${path} runs without Content Security Policy violations`, async ({
        page,
    }) => {
        await fakeCamera(page);
        const violations = await watchCspViolations(page);
        await page.goto(`/${path}`);
        await expect(
            page
                .locator('app-index-tile, default-layout, access-screen')
                .filter({ visible: true })
                .first()
        ).toBeVisible();
        // Let images, styles, and lazy pieces load.
        await page.waitForLoadState('networkidle');
        expect(violations).toEqual([]);
    });
}

test('the policy is in force and only allows requests to the app itself', async ({
    page,
}) => {
    const violations = await watchCspViolations(page);
    let reached = false;
    await page.route('https://example.com/**', (route) => {
        reached = true;

        return route.fulfill({ body: 'hello' });
    });
    await page.goto('/');
    await expect(page.locator('app-index-tile').first()).toBeVisible();

    // The city list comes from the app's own files.
    expect(
        await page.evaluate(() =>
            fetch('/cities.txt').then((response) => response.ok)
        )
    ).toBe(true);
    // Anywhere else is refused before a request is made.
    const outside = await page.evaluate(() =>
        fetch('https://example.com/data').then(
            () => 'loaded',
            () => 'refused'
        )
    );
    expect(outside).toBe('refused');
    expect(reached).toBe(false);
    await expect.poll(() => violations.length).toBeGreaterThan(0);
    // And so is code added to the page.
    const inline = await page.evaluate(() => {
        const script = document.createElement('script');
        script.textContent = 'window.__inlineRan = true;';
        document.body.append(script);

        return (window as any).__inlineRan === true;
    });
    expect(inline).toBe(false);
});

const showQr = (page: Page, text: string) =>
    page.evaluate(
        (svg) => (window as any).__show(svg),
        new QrService().svg(text, 'M')
    );

// iPhones have no native barcode reader, so ZBar's WebAssembly must be
// allowed to run.
test('the ZBar barcode reader runs under the policy', async ({ page }) => {
    await pictureCamera(page);
    await page.addInitScript(() => {
        localStorage.setItem('preferenceVersion', '[1,1]');
        localStorage.setItem('barcodeEngine', '[1,"Z_BAR"]');
    });
    const violations = await watchCspViolations(page);
    await page.goto('/barcode-reader');
    await expect(page.locator('barcode-reader-app video')).toBeVisible();
    await showQr(page, 'scanned by zbar');
    await expect(page.locator('barcode-reader-app .result')).toContainText(
        'scanned by zbar',
        { timeout: 20000 }
    );
    expect(violations).toEqual([]);
});
