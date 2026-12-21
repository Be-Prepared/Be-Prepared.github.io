import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';
import { LocalStorageService, storage } from './local-storage.service';

beforeEach(() => storage.clear());
afterEach(() => storage.clear());

test('values are stored with their version', () => {
    const item = LocalStorageService.number('n', 2);
    item.setItem(5);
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
    item.setItem('b');
    assert.equal(item.getItem(), 'b');
    // Saving something not allowed removes the old value.
    item.setItem('c');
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
