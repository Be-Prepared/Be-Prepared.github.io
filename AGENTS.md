# Notes for agents working on Be Prepared

An offline PWA toolbox (flashlight, compass, level, timers, and more). TypeScript, [Fudgel](https://github.com/fidian/fudgel) web components, RxJS, built with Vite. See README.md for what each tool does.

## Rules of the project

* Everything works offline. No network requests at runtime, no data leaves the device, no external libraries loaded from a CDN.
* Every page has a Content Security Policy (`src/content-security-policy.ts`), which also enforces the no-network rule (`connect-src 'self'`). GitHub Pages can't send headers, so the build writes `csp.js` (from `src/content-security-policy-script.ts`) and makes it the first script in `<head>` of every page; it adds the policy as a `<meta>` tag before anything else loads. Safari before 16 doesn't understand `'wasm-unsafe-eval'`, so `csp.js` gives Safari's engine without CSS container queries (same release) `'unsafe-eval'` as well, which ZBar needs there; every other browser gets the strict policy. Change the policy only in `content-security-policy.ts`, keep `csp.js` ES5 and dependency-free, and never add a static policy `<meta>` (policies only add up, so it would take the old-Safari allowance away). No inline `<script>` or `on*=` handlers; anything that loads a new kind of resource must fit the policy or change it with a comment saying why. `e2e/csp.spec.ts` opens every tool and fails on any violation, checks the policy in force, and fakes old Safari; add new tools to `TOOLS` in `e2e/helpers.ts`.
* Never cache permission results or hardware probe results. Check the permission when a tool opens; only hide a home screen tile when the hardware is missing (see `hasHardware` in `src/tile-defs.ts`). A denied permission must stay recoverable with "Try Again", and pressing it must visibly do something: report `AccessState.CHECKING` while the browser answers, which `access-screen` shows as a busy button and follows with "still blocked" when nothing changed.
* Release hardware when a screen closes and when the app goes to the background. A camera stream that isn't stopped keeps the camera locked.
* Be honest in the UI about what a web app can't do (accuracy, background limits, permissions). Timers and alarms show `<limits-notice>`.

## Commands

* `npm install`, then `npm start` (dev server on port 8080, exposed on the LAN).
* `npm test` type checks the tests (`tsconfig.test.json`) and runs them with Node's built-in test runner (`node:test` and `node:assert/strict`), loading TypeScript through `tsx`. Tests are `src/**/*.test.ts`. CI runs them before building and deploying `master` to GitHub Pages. Requires Node 22.13 or newer.
* `npx tsc --noEmit -p .` type checks the app. Test files are excluded there because they use Node's types; `tsconfig.test.json` covers them. `npm run build` type checks and builds.
* `npm run generate-pwa-assets` regenerates launcher icons from `site/public/app-icon.svg`.
* `npm run test:e2e:docker` runs the Playwright browser tests (`e2e/`) in Chromium, Firefox, and WebKit inside Playwright's Docker image, which is what CI uses. Screenshot baselines live in `e2e/__screenshots__/<project>/`; regenerate them with `npm run test:e2e:docker -- --update-snapshots` after an intended visual change, and look at the new images before committing. Keep the image version in `package.json`, `.github/workflows/main.yml`, and `@playwright/test` in step.
* Playwright stays at 1.64.1 because of a WebKit bug: https://bugs.webkit.org/show_bug.cgi?id=337643. In newer versions, `canvas.captureStream()`, which the fake camera uses, can stop after its first frame, so the barcode and file transfer tests time out in WebKit (about one run in five on 1.66.1). The latest version checked, 1.67.0-alpha-2026-12-26, still has it. To try a newer version, change it in all three places above, then run those tests many times before committing (`npm run test:e2e:docker -- barcode file-transfer --project=webkit --repeat-each=20`), since a single pass proves little. Dependabot ignores `@playwright/test` partly for this reason.
* `npm run size` reports the size each feature, library, and static file adds. Check it when adding data files or libraries; the app should stay small.
* Anything needed offline must be precached: see `workbox.globPatterns` in `vite.config.ts`. A file type missing there silently breaks offline use.

## Layout

* `src/<tool>-app/` — one directory per tool: `<tool>-app.component.ts`, `<tool>-app.module.ts` (exports), `<tool>-app.i18n.ts` (strings, keys prefixed with the tool name), plus pure logic modules and their tests.
* `src/shared/` — shared components: `default-layout` (screen with toolbar and back button; `frame` and `overlay` attributes), `icon-button`, `pretty-button`, `access-screen` (permission / unavailable / error states; give it `kind="location"` when asking for the GPS so iPhones get the right Settings steps), `limits-notice`, `show-modal`, `load-svg`, `copy-link` (put it next to any link that came from outside the app, once `isUrl` or `isSafeUrl` accepts it: installed apps can't open the real browser).
* `src/services/` — hardware and app services:
    * `access/access-controller.ts` — permission-gated resource lifecycle (check, prompt, acquire, release on hidden/pagehide/destroy). Used by `CameraService.controller()`, `MicrophoneService.controller()`, `NfcService.controller()`.
    * `camera.service.ts` — all camera streams go through here; torch helpers act on the open track.
    * `compass.service.ts`, `motion.service.ts` — orientation sensors, including iOS's tap-to-allow permission. Math lives in `compass/` and `motion/` with tests.
    * `reminder.service.ts` — the countdown timer and alarm clock, so they ring from any screen through `<reminder-ringer>`.
    * `geolocation.service.ts` — the GPS watch and its permission. Safari refuses every request from a page it has refused once, even after the setting is fixed, so a retry that is refused without asking reloads the page.
    * `clipboard.service.ts` — all copying goes through here; it shows a toast saying whether it worked.
    * `toast.service.ts` — short messages at the top of the screen. Its container is a live region (`role="status"`) added at startup and never removed, because screen readers don't announce text in one that has only just appeared.
    * `wake-lock.service.ts`, `alarm-sound.service.ts`, `preference.service.ts`.
    * `local-storage.service.ts` — saved values. `setItem` returns false when nothing was saved, usually because storage is full; check it before telling someone that something was saved. The app itself mentions full storage at most once every 10 seconds (`bootstrap.ts`).
* `src/tile-defs.ts` — home screen tiles and routes. `src/index.ts` exports every module. `src/i18n/en-us.ts` holds shared strings and spreads each tool's i18n file.
* `src/i18n/translations/<tag>.ts` — one file per language, listed in `src/i18n/languages.ts` and loaded on demand. `translations.test.ts` fails if any language is missing a key or changes a `{{placeholder}}` or HTML tag. When you add or change an English string, update every translation (or ask for help); never leave a translation with English text silently.
* `src/i18n/app-names.ts` — the installed app's name in each language, for the manifest (`name_localized`, `short_name_localized`). A new language needs a name here too; its test fails without one.
* `site/public/` — static files, including all icons.

## Adding a tool

1. Create `src/<tool>-app/` with component, module, and i18n files.
2. Export the module from `src/index.ts`, import and spread the strings in `src/i18n/en-us.ts`, add a `tile.<name>` label there, and add a tile to `src/tile-defs.ts`.
3. Draw an icon in `site/public/`.
4. Put math and logic in pure modules (no DOM, no Fudgel imports) and test them.

## Fudgel pitfalls

* Template expressions are a subset of JavaScript: property access, calls, `?.`, operators, `?:`, and parentheses. Anything longer than a short expression belongs in the controller.
* `attr` names are camelCase in the controller and kebab-case in HTML (`labelId` → `label-id`). Props are bound with `.prop="expr"`.
* Only top-level controller properties trigger updates; reassign objects and arrays.
* Templates can only use properties whose names don't start with `_`. The production build shortens `_names` (`mangleProps` in `vite.config.ts`), so `.prop="_thing"` works in the dev server and silently passes `undefined` in production. The browser tests run against the production build for this reason; a default import from a CommonJS library can break the same way.
* Don't put `role="status"` on an element inside the `*if` that shows its message. Screen readers only announce text added to a live region that was already there, so keep the region and put the `*if` inside it, as `access-screen` does.
* `#ref` elements inside `*if` exist a tick later. Attach things like a video `srcObject` in a `setTimeout`.
* Lifecycle hooks: `onInit`, `onViewInit`, `onChange`, `onDestroy`. Clean up timers, animation frames, subscriptions, listeners, audio, and hardware in `onDestroy`.
* Component styles are scoped to elements in the template, including in rules that start with `:host`. Anything added later doesn't get them: HTML injected with `i18n-html` uses inline styles, and `load-svg` sizes the image it loads itself.
* An attribute that isn't given leaves the class field's default in place (it is not set to `null`).
* Import `di` and `diOverride` from `src/di.ts`, in tests too. `fudgel/dist/di.js` is a separate container.
* In RxJS pipes that `switchMap` into a long-lived source (like GPS), put `takeUntil` last, or the inner source keeps running after the screen closes.

## Test pitfalls

* Await asynchronous results (for example `await firstValueFrom(observable)`) before asserting. An assertion inside a `subscribe` callback can run after the test has already passed.
* `assert.deepEqual(array, [])` narrows the array's type to `never[]` for the rest of the test. Check `array.length` instead when you keep using the array.

## Style

* 4-space indent, single quotes, Prettier settings in `.prettierrc`. Comments explain why, not what.
* Use the CSS variables from `site/index.html` (`--bg`, `--surface`, `--fg`, `--fg-muted`, `--accent`, `--border`, `--space-1..5`, `--radius-s/m/l`, and so on). Dark mode is pure black for OLED screens.
* Text sizes: anything people read (instructions, notices, help, table cells) is at least `1rem`. Captions such as the name of a reading, a table heading, or a tag are at least `0.9rem`; `0.85rem` only where a table or timeline has no room. Readings are larger than their captions. Check narrow phones (320px and 360px wide) after changing a size.
* Icons: 24×24 viewBox, `fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"`, no hard-coded colors, so they follow the theme.
* Every screen must work in portrait, landscape, light, and dark.
* Toolbar buttons (`slot="more-buttons"`) go in the same order on every screen: light first, then switch camera (`<camera-switch>`, on every screen that shows the camera), zoom out, zoom in, freeze, then reset, then calibrate or other settings. A button that's sometimes hidden keeps its place. When they don't fit on one line, `default-layout` wraps the first ones onto a second line and keeps Back in the corner; don't shrink or drop buttons to make room.
* All user-visible text goes through i18n, including unit symbols (`unit.*`), compass points (`direction.*`), and AM/PM. Format dates with `Intl` and `I18nService.locale()`, not `navigator.language`, so they follow the language picked in the app.
* Arabic is right to left. Use logical CSS (`margin-inline-start`, `text-align: start`) for anything that follows reading direction; keep physical `left`/`right` for geometry such as centering and gauges.

## Testing in a browser

* `e2e/helpers.ts` fakes a working or blocked camera for any browser. Use Playwright's `geolocation` and `permissions` options for location.
* Seeding localStorage in tests: set `preferenceVersion` to `[1, 1]` too, or the old preference migration rewraps saved values.

* Headless Chrome can fake a camera and microphone: `--use-fake-device-for-media-stream --use-fake-ui-for-media-stream`. `--virtual-time-budget` screenshots hang on camera screens; drive Chrome over the DevTools protocol with a real wait instead.
* Motion sensors can be simulated with `dispatchEvent(new DeviceOrientationEvent('deviceorientation', { alpha, beta, gamma }))`. Desktop Chrome also fires empty (null) orientation events, which the services treat as "no sensor" after a short grace period.
* Nothing replaces a real phone for sensors, torch, NFC, GPS, and audio levels. Say so when reporting results.
