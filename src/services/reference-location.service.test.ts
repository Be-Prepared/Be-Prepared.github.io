import { CitiesService } from './cities.service';
import { diOverride } from '../di';
import { GeolocationService } from './geolocation.service';
import { LatLon } from '../datatypes/lat-lon';
import { PermissionStatus } from './access/permission-status';
import { ReferenceLocationService } from './reference-location.service';
import { BehaviorSubject } from 'rxjs';
import assert from 'node:assert/strict';
import { test, TestContext } from 'node:test';

diOverride(CitiesService, {} as unknown as CitiesService);

const PERMISSION_DENIED = 1;
const POSITION_UNAVAILABLE = 2;

// The services with a GPS, a permission, and a clock that the test controls.
function setup(t: TestContext, initial: PermissionStatus) {
    t.mock.timers.enable({ apis: ['Date', 'setInterval', 'setTimeout'] });
    const listeners = new Map<
        number,
        { error: PositionErrorCallback; success: PositionCallback }
    >();
    const asked = { count: 0 };
    const ask = (success: PositionCallback, error: PositionErrorCallback) => {
        asked.count += 1;
        listeners.set(asked.count, { error, success });

        return asked.count;
    };
    Object.defineProperty(globalThis.navigator, 'geolocation', {
        configurable: true,
        value: {
            clearWatch: (id: number) => listeners.delete(id),
            // Answers once, and only the watches matter here.
            getCurrentPosition: () => {},
            watchPosition: ask,
        },
    });
    const permission = new BehaviorSubject(initial);
    diOverride(
        GeolocationService,
        new GeolocationService({ permission: () => permission })
    );
    const service = new ReferenceLocationService();

    return {
        // How many times watching the GPS started.
        asked,
        fail: (code: number) =>
            listeners.forEach(({ error }) =>
                error({
                    code,
                    message: '',
                    PERMISSION_DENIED,
                    POSITION_UNAVAILABLE,
                    TIMEOUT: 3,
                })
            ),
        fix: (latitude: number, longitude: number) =>
            listeners.forEach(({ success }) =>
                success({
                    coords: { accuracy: 5, latitude, longitude },
                    timestamp: Date.now(),
                } as GeolocationPosition)
            ),
        // Everything it emits. It should be one answer, and then it's done.
        get: () => {
            const answers: (LatLon | null | 'done')[] = [];
            service.getReference().subscribe({
                complete: () => answers.push('done'),
                next: (answer) => answers.push(answer),
            });

            return answers;
        },
        permission,
        tick: (ms: number) => t.mock.timers.tick(ms),
    };
}

// Regression test: this used to wait for the full 10 seconds.
test('refusing the prompt answers right away', (t) => {
    const { fail, get } = setup(t, PermissionStatus.PROMPT);
    const answers = get();
    assert.equal(answers.length, 0);
    fail(PERMISSION_DENIED);
    assert.deepEqual(answers, [null, 'done']);
});

test('a permission that is already blocked never starts the GPS', (t) => {
    const { asked, get } = setup(t, PermissionStatus.DENIED);
    assert.deepEqual(get(), [null, 'done']);
    assert.equal(asked.count, 0);
});

test('other errors can still be followed by a position', (t) => {
    const { fail, fix, get, tick } = setup(t, PermissionStatus.GRANTED);
    const answers = get();
    fail(POSITION_UNAVAILABLE);
    tick(5000);
    assert.equal(answers.length, 0);
    fix(1, 2);
    assert.deepEqual(answers, [{ lat: 1, lon: 2 }, 'done']);
});

test('the position is used, and again for ten minutes', (t) => {
    const { asked, fix, get, tick } = setup(t, PermissionStatus.GRANTED);
    const answers = get();
    fix(1, 2);
    assert.deepEqual(answers, [{ lat: 1, lon: 2 }, 'done']);
    const before = asked.count;
    tick(10 * 60 * 1000 - 1);
    assert.deepEqual(get(), [{ lat: 1, lon: 2 }, 'done']);
    assert.equal(asked.count, before);
    tick(1);
    assert.equal(get().length, 0, 'too old, so the GPS is asked again');
    assert.ok(asked.count > before);
});

// Reading and answering the prompt takes a while, and so can the first fix.
test('the time for a position starts once it is allowed', (t) => {
    const { fix, get, permission, tick } = setup(t, PermissionStatus.PROMPT);
    const answers = get();
    tick(9000);
    permission.next(PermissionStatus.GRANTED);
    tick(9000);
    assert.equal(answers.length, 0);
    fix(1, 2);
    assert.deepEqual(answers, [{ lat: 1, lon: 2 }, 'done']);
});

test('a prompt that is never answered ends after ten seconds', (t) => {
    const { get, tick } = setup(t, PermissionStatus.PROMPT);
    const answers = get();
    tick(9999);
    assert.equal(answers.length, 0);
    tick(1);
    assert.deepEqual(answers, [null, 'done']);
});

test('a refusal does not count once location is allowed', (t) => {
    const { fail, fix, get, permission, tick } = setup(
        t,
        PermissionStatus.PROMPT
    );
    get();
    fail(PERMISSION_DENIED);
    // Allowed in the settings while the refused watch is still around.
    tick(1000);
    permission.next(PermissionStatus.GRANTED);
    const answers = get();
    assert.equal(answers.length, 0);
    fix(1, 2);
    assert.deepEqual(answers, [{ lat: 1, lon: 2 }, 'done']);
});
