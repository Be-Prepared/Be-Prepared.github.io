import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';
import { LocalStorageService, storage } from './local-storage.service';

beforeEach(() => storage.clear());
afterEach(() => storage.clear());

test('values are stored with their version', () => {
    const item = LocalStorageService.number('n', 2);
    assert.equal(item.setItem(5), true);
    assert.equal(storage.getItem('n'), '[2,5]');
    assert.equal(item.getItem(), 5);
    item.reset();
    assert.equal(item.getItem(), null);
});

test('a value saved under another version is ignored', () => {
    LocalStorageService.number('n', 1).setItem(5);
    assert.equal(LocalStorageService.number('n', 2).getItem(), null);
});

test('values of the wrong type are ignored', () => {
    LocalStorageService.string('s').setItem('text');
    assert.equal(LocalStorageService.number('s').getItem(), null);
    assert.equal(LocalStorageService.boolean('s').getItem(), null);
    assert.equal(LocalStorageService.string('s').getItem(), 'text');
});

test('damaged data reads as nothing instead of throwing', () => {
    for (const raw of ['{', 'null', '5', '[]', '"x"']) {
        storage.setItem('n', raw);
        assert.equal(LocalStorageService.number('n').getItem(), null, raw);
    }
});

test('lists only accept and return allowed values', () => {
    const item = LocalStorageService.list('l', ['a', 'b']);
    assert.equal(item.setItem('b'), true);
    assert.equal(item.getItem(), 'b');
    // Saving something not allowed removes the old value.
    assert.equal(item.setItem('c'), false);
    assert.equal(storage.getItem('l'), null);
    storage.setItem('l', '[1,"c"]');
    assert.equal(item.getItem(), null);
});

test('enums accept their values', () => {
    enum Color {
        Red = 'red',
        Blue = 'blue',
    }
    const item = LocalStorageService.enum('e', Color);
    item.setItem(Color.Blue);
    assert.equal(item.getItem(), Color.Blue);
});

test('json values go through the validator', () => {
    const item = LocalStorageService.json<{ x: number }>(
        'j',
        1,
        (value) => typeof value?.x === 'number'
    );
    item.setItem({ x: 1 });
    assert.deepEqual(item.getItem(), { x: 1 });
    storage.setItem('j', '[1,{"x":"1"}]');
    assert.equal(item.getItem(), null);
});

test('a value that does not fit is dropped and everything else is kept', async (t) => {
    const waypoints = LocalStorageService.string('waypoints');
    const big = LocalStorageService.string('big');
    waypoints.setItem('home');
    big.setItem('old');
    const failed: string[] = [];
    const subscription = LocalStorageService.writeFailed.subscribe((key) =>
        failed.push(key)
    );
    t.after(() => subscription.unsubscribe());
    t.mock.method(console, 'error', () => {});
    const setItem = t.mock.method(storage, 'setItem', () => {
        const error = new Error('The quota has been exceeded.');
        error.name = 'QuotaExceededError';
        throw error;
    });

    assert.equal(big.setItem('x'.repeat(1000)), false);
    setItem.mock.restore();

    assert.equal(waypoints.getItem(), 'home');
    assert.equal(big.getItem(), 'old');
    assert.deepEqual(failed, ['big']);
});
