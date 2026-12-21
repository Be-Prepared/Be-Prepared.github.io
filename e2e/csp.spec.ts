import { expect, Page, test } from '@playwright/test';
import {
    expectPolicy,
    fakeCamera,
    pictureCamera,
    TOOLS,
    watchCspViolations,
} from './helpers';
import { QrService } from '../src/services/qr.service';
import {
    CONTENT_SECURITY_POLICY,
    OLD_SAFARI_CONTENT_SECURITY_POLICY,
} from '../src/content-security-policy';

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
        await expectPolicy(page, CONTENT_SECURITY_POLICY);
    });
}

// csp.js adds the policy, so it has to come before anything else that can
// load or run, and no page may have code of its own.
for (const file of ['/', '/404.html']) {
    test(`${file} loads csp.js first and has no inline code`, async ({
        request,
    }) => {
        const html = await (await request.get(file)).text();
        const head = html.replace(/^[\s\S]*?<head>/i, '');
        expect(head).toMatch(
            /^(<meta charset="[^"]*">)?<script src="\/csp.js"><\/script>/i
        );
        // The policy comes from csp.js only.
        expect(html).not.toMatch(/http-equiv="?Content-Security-Policy/i);

        for (const tag of html.match(/<script\b[^>]*>[\s\S]*?<\/script>/gi) ??
            []) {
            expect(tag).toMatch(/^<script\b[^>]*\bsrc=[^>]*><\/script>$/i);
        }

        expect(html).not.toMatch(/<[^>]+\son[a-z]+\s*=/i);
        expect(html).not.toMatch(/javascript:/i);
        const csp = await request.get('/csp.js');
        expect(csp.ok()).toBe(true);
        expect(csp.headers()['content-type']).toMatch(/javascript/);
    });
}

test('the 404 page runs under the strict policy', async ({ page }) => {
    const violations = await watchCspViolations(page);
    await page.goto('/404.html');
    await page.waitForURL((url) => url.pathname === '/');
    await expect(page.locator('app-index-tile').first()).toBeVisible();
    expect(violations).toEqual([]);
    await expectPolicy(page, CONTENT_SECURITY_POLICY);
});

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
    await expectPolicy(page, CONTENT_SECURITY_POLICY);
    // Code from strings is refused.
    expect(await page.evaluate(evalRuns)).toBe(false);
    // And so is code added to the page.
    const inline = await page.evaluate(() => {
        const script = document.createElement('script');
        script.textContent = 'window.__inlineRan = true;';
        document.body.append(script);

        return (window as any).__inlineRan === true;
    });
    expect(inline).toBe(false);
});

// Runs code from a string through a timer, which only 'unsafe-eval' allows.
// (Playwright's own page.evaluate is exempt from the policy, so eval()
// called directly from it would prove nothing.)
const evalRuns = () =>
    new Promise<boolean>((resolve) => {
        (window as any).__evalRan = false;
        setTimeout('window.__evalRan = true' as any, 0);
        setTimeout(() => resolve((window as any).__evalRan === true), 200);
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

// Safari before 16 doesn't know 'wasm-unsafe-eval', so csp.js gives it
// 'unsafe-eval' instead. Playwright's browsers are all newer, so the check
// csp.js makes (Safari's engine without container queries) is faked.
test("old Safari gets 'unsafe-eval' and ZBar still scans", async ({ page }) => {
    await page.addInitScript(() => {
        Object.defineProperty(Navigator.prototype, 'vendor', {
            configurable: true,
            get: () => 'Apple Computer, Inc.',
        });
        const supports = CSS.supports;
        CSS.supports = function (...args: any[]) {
            return /container/.test(String(args[0]))
                ? false
                : (supports as any).apply(CSS, args);
        } as any;
    });
    await pictureCamera(page);
    await page.addInitScript(() => {
        localStorage.setItem('preferenceVersion', '[1,1]');
        localStorage.setItem('barcodeEngine', '[1,"Z_BAR"]');
    });
    const violations = await watchCspViolations(page);
    await page.goto('/barcode-reader');
    await expectPolicy(page, OLD_SAFARI_CONTENT_SECURITY_POLICY);
    expect(OLD_SAFARI_CONTENT_SECURITY_POLICY).toContain(
        "script-src 'self' 'wasm-unsafe-eval' 'unsafe-eval' "
    );
    // The looser policy really is the one in force.
    expect(await page.evaluate(evalRuns)).toBe(true);
    await expect(page.locator('barcode-reader-app video')).toBeVisible();
    await showQr(page, 'scanned on old safari');
    await expect(page.locator('barcode-reader-app .result')).toContainText(
        'scanned on old safari',
        { timeout: 20000 }
    );
    expect(violations).toEqual([]);
});
