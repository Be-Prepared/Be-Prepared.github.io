import assert from 'node:assert/strict';
import { test } from 'node:test';
import { UrlService } from './url.service';

const urlService = new UrlService();

test('isUrl accepts allowed schemes', () => {
    assert.equal(urlService.isUrl('https://example.com'), true);
    assert.equal(urlService.isUrl('geo:37.78,-122.39'), true);
    assert.equal(urlService.isUrl('mailto:someone@example.com'), true);
});

test('isUrl ignores the case of the scheme', () => {
    assert.equal(urlService.isUrl('HTTPS://EXAMPLE.COM'), true);
    assert.equal(urlService.isUrl('Http://example.com'), true);
    assert.equal(urlService.isUrl('GEO:37.78,-122.39'), true);
});

test('isUrl rejects other text', () => {
    assert.equal(urlService.isUrl('javascript:alert(1)'), false);
    assert.equal(urlService.isUrl('JAVASCRIPT:alert(1)'), false);
    assert.equal(urlService.isUrl('hello world'), false);
    assert.equal(urlService.isUrl('httpsx://example.com'), false);
});

test('toAddress keeps ordinary links as they are', () => {
    for (const url of [
        'https://example.com/a?b=1&c=%20d#e',
        'geo:37.78,-122.39?q=37.78,-122.39(Name)',
        'mailto:someone@example.com?subject=Hi',
        'tel:+15555550123',
    ]) {
        assert.equal(urlService.toAddress(url), url);
    }
});

test('toAddress writes links the way browsers do', () => {
    assert.equal(
        urlService.toAddress('HTTPS://EXAMPLE.COM/A'),
        'https://example.com/A'
    );
    assert.equal(
        urlService.toAddress('https://example.com/\nrun this\n'),
        'https://example.com/run%20this'
    );
    // A character that makes the rest of the text read backwards.
    assert.equal(
        urlService.toAddress('https://example.com/\u202egnp.exe'),
        'https://example.com/%E2%80%AEgnp.exe'
    );
});

test('toAddress never passes on control or invisible characters', () => {
    assert.equal(
        urlService.toAddress('https://\nrun\u202e this\r\n\u001b\u007f\u0085\u200b\u2028\u2066'),
        'https://run this'
    );
});
