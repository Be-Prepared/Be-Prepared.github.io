import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { CitiesService } from './cities.service';
import { firstValueFrom } from 'rxjs';
import { readFileSync } from 'node:fs';

const realFetch = globalThis.fetch;

afterEach(() => {
    globalThis.fetch = realFetch;
});

let requests = 0;

function serve(text: string | Error, status = 200) {
    requests = 0;
    globalThis.fetch = (async () => {
        requests += 1;

        if (text instanceof Error) {
            throw text;
        }

        return new Response(text, { status });
    }) as typeof fetch;
}

const CITIES = () =>
    readFileSync(new URL('../../site/public/cities.txt', import.meta.url), 'utf8');

test('the bundled city list decodes to the right places', async () => {
    serve(CITIES());
    const service = new CitiesService();
    const minneapolis = await firstValueFrom(service.getCityByName(' MINNEAPOLIS '));
    assert.ok(minneapolis);
    assert.ok(Math.abs(minneapolis.lat - 44.98) < 0.01, `${minneapolis.lat}`);
    assert.ok(Math.abs(minneapolis.lon - -93.26) < 0.01, `${minneapolis.lon}`);
    const tokyo = await firstValueFrom(service.getCityByName('Tokyo'));
    assert.ok(tokyo && Math.abs(tokyo.lat - 35.69) < 0.01);
    assert.ok(Math.abs(tokyo.lon - 139.69) < 0.01);
    assert.equal(await firstValueFrom(service.getCityByName('Nowhere')), null);
});

test('cities can be found with or without accents', async () => {
    serve(CITIES());
    const service = new CitiesService();
    const plain = await firstValueFrom(service.getCityByName('A Coruna'));
    const accented = await firstValueFrom(service.getCityByName('a coruña'));
    assert.ok(plain);
    assert.deepEqual(accented, plain);
});

test('local spellings find the city whatever their case', async () => {
    serve(CITIES());
    const service = new CitiesService();
    const expected: [string, string][] = [
        ['İstanbul', 'Istanbul'],
        ['İSTANBUL', 'Istanbul'],
        ['İZMİR', 'Izmir'],
        ['ığdır', 'Igdir'],
        ['IĞDIR', 'Igdir'],
        ['Hà Nội', 'Hanoi'],
        ['Hải Phòng', 'Haiphong'],
        ['Đà Nẵng', 'Da Nang'],
        ['Đà Lạt', 'Da Lat'],
        ['Hồ Chí Minh', 'Ho Chi Minh City'],
        ['TP. Hồ Chí Minh', 'Ho Chi Minh City'],
        ['Sài Gòn', 'Ho Chi Minh City'],
        ['Thành phố Hồ Chí Minh', 'Ho Chi Minh City'],
        ['TP.HCM', 'Ho Chi Minh City'],
        // Only some of the accents, or the accented spelling hyphenated.
        ['Jalál Abad', 'Jalal-Abad'],
        ['Białoleka', 'Bialoleka'],
        ['Bad Homburg-vor-der-Höhe', 'Bad Homburg vor der Hoehe'],
        // The Icelandic letter (U+00D0) that looks like the Vietnamese one.
        ['\u00d0à Nẵng', 'Da Nang'],
        // Other cities have the same letters without the space.
        ['Co Do', 'Cờ Đỏ'],
        ['jalal abad', 'Jalal-Abad'],
        ['San  José', 'San José'],
        // Typed with separate accents, as some keyboards do.
        ['San José'.normalize('NFD'), 'San José'],
        ['Hà Nội'.normalize('NFD'), 'Hanoi'],
    ];

    for (const [typed, name] of expected) {
        const city = await firstValueFrom(service.getCityByName(typed));
        assert.equal(city?.name, name, typed);
    }
});

test('an exact name wins over one that only differs by accents', async () => {
    serve(CITIES());
    const service = new CitiesService();

    for (const name of [
        'San Jose',
        'San José',
        'Los Angeles',
        'Los Ángeles',
        // Without a space, the folded name is the same as the plain one.
        'Bari',
        'Bāri',
        'Raipur',
        'Rāipur',
    ]) {
        const city = await firstValueFrom(service.getCityByName(name));
        assert.equal(city?.name, name);
    }
});

test('text without letters or digits finds nothing', async () => {
    serve(CITIES());
    const service = new CitiesService();
    assert.equal(await firstValueFrom(service.getCityByName('')), null);
    assert.equal(await firstValueFrom(service.getCityByName(' - ° ')), null);
});

test('a failed download gives an empty list', async (t) => {
    t.mock.method(console, 'error', () => {});
    serve(new Error('offline'));
    const service = new CitiesService();
    assert.equal((await firstValueFrom(service.getCitiesObservable())).length, 0);
    assert.equal(await firstValueFrom(service.getCityByName('Tokyo')), null);
});

test('an error page is not read as a city list', async (t) => {
    t.mock.method(console, 'error', () => {});
    serve('<!doctype html><html><body>Page not found</body></html>', 404);
    const service = new CitiesService();
    assert.equal((await firstValueFrom(service.getCitiesObservable())).length, 0);
});

test('a failed download is tried again the next time', async (t) => {
    t.mock.method(console, 'error', () => {});
    serve('Service unavailable for a while', 503);
    const service = new CitiesService();
    assert.equal(await firstValueFrom(service.getCityByName('Tokyo')), null);
    assert.equal(requests, 1);

    serve(CITIES());
    assert.ok(await firstValueFrom(service.getCityByName('Tokyo')));
    assert.equal(requests, 1);
    // Once loaded, the list is kept.
    assert.ok(await firstValueFrom(service.getCityByName('Paris')));
    assert.equal(requests, 1);
});
