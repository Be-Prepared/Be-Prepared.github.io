import { expect, Page, test } from '@playwright/test';
import { blockedCamera, holdToasts, watchErrors } from './helpers';

// A fake GPS, installed again on every page load like the real one.
//
// "sticky" behaves like Safari: once a page has been refused, every later
// request from that page is refused without asking, and the browser always
// says it would ask. Only a new page load starts over. The test "fixes the
// phone's settings" by setting sessionStorage.locationAllowed.
function installGeolocation(options: { reported: string; sticky: boolean; firstError?: number }) {
    sessionStorage.setItem('loads', `${+(sessionStorage.getItem('loads') || 0) + 1}`);
    let refused = false;
    let failures = options.firstError ? 1 : 0;
    const error = (code: number) => ({
        code,
        message: '',
        PERMISSION_DENIED: 1,
        POSITION_UNAVAILABLE: 2,
        TIMEOUT: 3,
    });
    const answer = (success: PositionCallback, failure?: PositionErrorCallback | null) => {
        if (refused || sessionStorage.getItem('locationAllowed') !== '1') {
            refused = options.sticky;
            failure?.(error(1) as GeolocationPositionError);
        } else if (failures > 0) {
            failures -= 1;
            failure?.(error(options.firstError!) as GeolocationPositionError);
        } else {
            success({
                coords: {
                    accuracy: 5,
                    altitude: null,
                    altitudeAccuracy: null,
                    heading: null,
                    latitude: 38.8894838,
                    longitude: -77.0352791,
                    speed: null,
                },
                timestamp: Date.now(),
            } as GeolocationPosition);
        }
    };
    const timers = new Map<number, ReturnType<typeof setInterval>>();
    let nextId = 1;
    const geolocation = {
        clearWatch: (id: number) => {
            clearInterval(timers.get(id));
            timers.delete(id);
        },
        getCurrentPosition: (success: PositionCallback, failure?: PositionErrorCallback | null) =>
            setTimeout(() => answer(success, failure), 20),
        watchPosition: (success: PositionCallback, failure?: PositionErrorCallback | null) => {
            const id = nextId++;
            timers.set(id, setInterval(() => answer(success, failure), 100));

            return id;
        },
    };
    Object.defineProperty(Navigator.prototype, 'geolocation', {
        configurable: true,
        get: () => geolocation,
    });
    const query = Permissions.prototype.query;
    Permissions.prototype.query = function (descriptor: any) {
        return descriptor.name === 'geolocation'
            ? Promise.resolve({ state: options.reported, onchange: null } as any)
            : query.call(this, descriptor);
    };
}

const loads = (page: Page) => page.evaluate(() => +sessionStorage.getItem('loads')!);
const coordinates = (page: Page) => page.locator('location-app .coordinates');

// Regression test: with location switched off for Safari, "Try Again" did
// nothing even after it was switched back on, because Safari keeps refusing
// a page it has refused once.
test('try again asks again after location is unblocked in Settings', async ({ page }) => {
    await page.addInitScript(installGeolocation, { reported: 'prompt', sticky: true });
    const errors = watchErrors(page);
    await page.goto('/location');
    await expect(page.getByText('Permission Needed')).toBeVisible();
    await page.getByRole('button', { name: 'Allow' }).click();
    await expect(page.getByText('Permission Blocked')).toBeVisible();
    expect(await loads(page)).toBe(1);

    await page.evaluate(() => sessionStorage.setItem('locationAllowed', '1'));
    await page.getByRole('button', { name: 'Try Again' }).click();
    // A fresh page, which the browser is willing to ask.
    await expect(page.getByText('Permission Needed')).toBeVisible();
    expect(await loads(page)).toBe(2);
    await page.getByRole('button', { name: 'Allow' }).click();
    await expect(coordinates(page)).toContainText('38°');
    errors.expectNone();
});

test('try again says so when it is still blocked', async ({ page }) => {
    await page.clock.install({ time: new Date('2026-11-05T12:00:00Z') });
    await page.addInitScript(installGeolocation, { reported: 'denied', sticky: false });
    await page.goto('/location');
    await expect(page.getByText('Permission Blocked')).toBeVisible();
    await expect(page.getByText('Tried again')).toHaveCount(0);

    // "Checking…" shows for 600ms, and a busy test machine can take longer
    // than that between the click and the next check. Stopping the page's
    // clock keeps it up until it has been seen. Pausing has to jump forward,
    // so it jumps well past the time the page took to load.
    await page.clock.pauseAt(new Date('2026-11-05T13:00:00Z'));
    const retry = page.getByRole('button', { name: 'Try Again' });
    await retry.click();
    await expect(page.getByRole('button', { name: 'Checking…' })).toBeVisible();
    await page.clock.runFor(1000);
    await expect(page.getByText('Tried again. It is still blocked.')).toBeVisible();
    await expect(retry).toBeVisible();
    // The browser itself remembers this block, so starting over is no use.
    expect(await loads(page)).toBe(1);

    // Allowed in the browser's settings: the next press works.
    await page.clock.resume();
    await page.evaluate(() => sessionStorage.setItem('locationAllowed', '1'));
    await retry.click();
    await expect(coordinates(page)).toContainText('38°');
    expect(await loads(page)).toBe(1);
});

// Screen readers only announce changes inside a live region they already know
// about, so the same one has to stay on the page through every answer.
const announced = (page: Page) => page.locator('access-screen [role="status"]');

test('refusing the prompt is announced', async ({ page }) => {
    await page.addInitScript(installGeolocation, { reported: 'prompt', sticky: false });
    await page.goto('/location');
    await expect(announced(page)).toHaveText('Permission Needed');
    const region = await announced(page).elementHandle();
    await page.getByRole('button', { name: 'Allow' }).click();
    await expect(announced(page)).toHaveText('Permission Blocked');
    expect(await region!.evaluate((element) => element.isConnected)).toBe(true);
});

test('each try again is announced', async ({ page }) => {
    await page.clock.install({ time: new Date('2026-11-05T12:00:00Z') });
    await page.addInitScript(installGeolocation, { reported: 'denied', sticky: false });
    await page.goto('/location');
    await expect(announced(page)).toHaveText('Permission Blocked');
    const region = await announced(page).elementHandle();
    const again = announced(page).getByText('Tried again. It is still blocked.');
    // Its place on the screen won't do, because clicking can scroll to it.
    const buttonPlace = () =>
        page
            .locator('access-screen pretty-button')
            .first()
            .evaluate(
                (button) =>
                    button.getBoundingClientRect().top -
                    button.closest('.card')!.getBoundingClientRect().top
            );
    await page.clock.pauseAt(new Date('2026-11-05T13:00:00Z'));
    const retry = page.getByRole('button', { name: 'Try Again' });
    await retry.click();
    await page.clock.runFor(1000);
    await expect(again).toBeVisible();
    const place = await buttonPlace();

    // The same answer again: gone for everyone while it's checking, and then
    // back. The button stays put under the finger.
    await retry.click();
    await expect(page.getByRole('button', { name: 'Checking…' })).toBeVisible();
    await expect(again).toBeHidden();
    expect(await buttonPlace()).toBeCloseTo(place);
    await page.clock.runFor(1000);
    await expect(again).toBeVisible();
    expect(await buttonPlace()).toBeCloseTo(place);
    expect(await region!.evaluate((element) => element.isConnected)).toBe(true);
});

// Regression test: it kept showing "Getting current location..." for 10
// seconds after the answer.
test('refusing location for shorthand coordinates says so right away', async ({ page }) => {
    await page.clock.install({ time: new Date('2026-11-05T12:00:00Z') });
    await page.addInitScript(installGeolocation, { reported: 'prompt', sticky: false });
    await page.goto('/sun-moon');
    await holdToasts(page);
    const input = page.locator('sun-moon-app pretty-input input').first();
    await expect(input).toBeVisible();
    await page.clock.pauseAt(new Date('2026-11-05T13:00:00Z'));
    await input.fill('CWC8+R9');
    await input.blur();
    await expect(page.getByText('Getting current location...')).toBeVisible();
    await page.clock.runFor(1000);
    await expect(page.locator('.toast')).toContainText('Shorthand needs your current location');
    await expect(page.getByText('Getting current location...')).toHaveCount(0);
});

test('a slow lookup does not replace a location typed after it', async ({ page }) => {
    await page.clock.install({ time: new Date('2026-11-05T12:00:00Z') });
    await page.addInitScript(installGeolocation, { reported: 'granted', sticky: false });
    await page.addInitScript(() => sessionStorage.setItem('locationAllowed', '1'));
    await page.goto('/sun-moon');
    const input = page.locator('sun-moon-app pretty-input input').first();
    await expect(input).toBeVisible();
    await page.clock.pauseAt(new Date('2026-11-05T13:00:00Z'));
    await input.fill('CWC8+R9');
    await input.press('Enter');
    await expect(page.getByText('Getting current location...')).toBeVisible();
    await input.fill('10 20');
    await input.press('Enter');
    await expect(page.getByText('Getting current location...')).toHaveCount(0);
    await page.clock.runFor(1000);
    await expect(input).toHaveValue('10 20');
    expect(
        await page.evaluate(() => localStorage.getItem('sunMoonLocation'))
    ).toBe('[1,"10 20"]');
});

test.describe('on an iPhone', () => {
    test.use({
        userAgent:
            'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1',
    });

    test('a blocked location names the settings to change', async ({ page }) => {
        await page.addInitScript(installGeolocation, { reported: 'prompt', sticky: true });
        await page.goto('/location');
        await page.getByRole('button', { name: 'Allow' }).click();
        const hint = page.locator('access-screen .hint');
        await expect(hint).toContainText('Location Services');
        await expect(hint).toContainText('Safari Websites');
        await expect(hint.locator('li')).toHaveCount(3);
    });

    test('a blocked camera keeps the general advice', async ({ page }) => {
        await blockedCamera(page);
        await page.goto('/magnifier');
        await expect(page.getByText('Permission Blocked')).toBeVisible();
        await expect(page.locator('access-screen .hint')).toContainText('iOS is blocking it');
        await expect(page.locator('access-screen .hint li')).toHaveCount(0);
    });
});

// Regression test: a good fix after an error left the screen blank.
test('the position shows once an error clears', async ({ page }) => {
    await page.addInitScript(installGeolocation, {
        firstError: 2,
        reported: 'granted',
        sticky: false,
    });
    await page.addInitScript(() => sessionStorage.setItem('locationAllowed', '1'));
    const errors = watchErrors(page);
    await page.goto('/location');
    await expect(coordinates(page)).toContainText('38°');
    await expect(page.getByText('There was an error')).toHaveCount(0);
    errors.expectNone();
});
