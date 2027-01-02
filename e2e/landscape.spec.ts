import { watchErrors } from './helpers';
import { expect, test } from '@playwright/test';

// Phones on their side: short, and narrow enough that columns compete.
test.use({ viewport: { width: 640, height: 360 } });

test('speed fills its space with the number', async ({ page }) => {
    const errors = watchErrors(page);
    // Playwright's own fake location has no speed.
    await page.addInitScript(() => {
        const position = {
            coords: {
                accuracy: 5,
                altitude: null,
                altitudeAccuracy: null,
                heading: null,
                latitude: 38.8894838,
                longitude: -77.0352791,
                // Meters per second: 64 mph.
                speed: 29,
            },
            timestamp: Date.now(),
        };
        Geolocation.prototype.watchPosition = (success: any) => {
            setTimeout(() => success(position));

            return 1;
        };
        Geolocation.prototype.clearWatch = () => {};
        Geolocation.prototype.getCurrentPosition = (success: any) => {
            setTimeout(() => success(position));
        };
        const query = Permissions.prototype.query;
        Permissions.prototype.query = function (descriptor: any) {
            return descriptor.name === 'geolocation'
                ? Promise.resolve({ state: 'granted', onchange: null } as any)
                : query.call(this, descriptor);
        };
    });
    await page.goto('/speed');
    const number = page.locator('speed-app').getByText('64', { exact: true });
    await expect(number).toBeVisible();
    // Limited by the height or the width, whichever runs out first. The
    // height is the screen's, since the number's own box could collapse.
    await expect
        .poll(() =>
            number.evaluate((element) => {
                const range = document.createRange();
                range.selectNodeContents(element);
                const text = range.getBoundingClientRect();
                const { width } = element
                    .closest('.speed-display')!
                    .getBoundingClientRect();
                const { height } = element
                    .closest('.wrapper')!
                    .getBoundingClientRect();

                return Math.max(text.width / width, text.height / height);
            })
        )
        .toBeGreaterThan(0.5);
    await expect(number).toBeInViewport({ ratio: 1 });
    errors.expectNone();
});

// Around the width where the laps move beside the time. German has some of
// the longest labels.
for (const width of [568, 640, 703, 704, 844]) {
    for (const language of ['en-US', 'de']) {
        test(`stopwatch fits with laps and hours, ${width}px wide, ${language}`, async ({
            page,
        }) => {
            const errors = watchErrors(page);
            await page.setViewportSize({ width, height: 360 });
            await page.addInitScript((language) => {
                const ms = 11 * 3600000;
                localStorage.setItem('language', JSON.stringify([1, language]));
                localStorage.setItem(
                    'stopwatch.state',
                    JSON.stringify([
                        1,
                        {
                            accumulatedMs: ms,
                            laps: [ms / 3, ms / 2, ms],
                            startedAt: null,
                        },
                    ])
                );
            }, language);
            await page.goto('/stopwatch');
            await expect(page.locator('html')).toHaveAttribute(
                'lang',
                language
            );
            await expect(page.locator('stopwatch-app .laps')).toBeVisible();
            const [wrapper, time, controls, laps] = await page.evaluate(() =>
                ['.wrapper', '.time', '.controls', '.laps'].map((selector) => {
                    const { bottom, left, right, top } = document
                        .querySelector(`stopwatch-app ${selector}`)!
                        .getBoundingClientRect();

                    return { bottom, left, right, top };
                })
            );

            for (const box of [time, controls, laps]) {
                expect(box.left).toBeGreaterThanOrEqual(wrapper.left - 1);
                expect(box.right).toBeLessThanOrEqual(wrapper.right + 1);
            }

            for (const box of [time, controls]) {
                expect(
                    box.right <= laps.left || box.bottom <= laps.top,
                    'the laps are beside or below'
                ).toBe(true);
            }

            errors.expectNone();
        });
    }
}
