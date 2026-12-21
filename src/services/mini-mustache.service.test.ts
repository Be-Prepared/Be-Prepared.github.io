import assert from 'node:assert/strict';
import { MiniMustacheService } from './mini-mustache.service';
import { test } from 'node:test';

const service = new MiniMustacheService();

test('placeholders are filled in, with or without spaces', () => {
    assert.equal(
        service.parse('{{a}} and {{ b }}', { a: '1', b: '2' }),
        '1 and 2'
    );
});

test('missing values become empty', () => {
    assert.equal(service.parse('[{{gone}}]', {}), '[]');
});

test('text without placeholders is unchanged', () => {
    assert.equal(service.parse('a { b } c', { b: 'x' }), 'a { b } c');
});
