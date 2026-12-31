import assert from 'node:assert/strict';
import { APP_NAME, APP_NAMES, manifestNames } from './app-names';
import { DEFAULT_LANGUAGE, LANGUAGES } from './languages';
import { enUS } from './en-us';
import { test } from 'node:test';

test('the app has a name in every language', () => {
    const translated = Object.keys(LANGUAGES).filter(
        (tag) => tag !== DEFAULT_LANGUAGE
    );
    assert.deepEqual(Object.keys(APP_NAMES).sort(), translated.sort());

    for (const [tag, name] of Object.entries(APP_NAMES)) {
        assert.equal(name, name.trim(), tag);
        // The longest name so far; phones may already cut that one off.
        assert.ok(name.length > 0 && name.length <= 14, `${tag}: ${name}`);
    }

    // A repeated name is a copy and paste mistake.
    const names = [APP_NAME, ...Object.values(APP_NAMES)];
    assert.equal(new Set(names).size, names.length);
});

test('the English name matches the title shown in the app', () => {
    assert.equal(APP_NAME, enUS['app.title']);
    assert.equal(manifestNames().name, APP_NAME);
    assert.equal(manifestNames().short_name, APP_NAME);
});

test('the manifest names have the direction of their language', () => {
    const { name_localized, short_name_localized } = manifestNames();

    for (const names of [name_localized, short_name_localized]) {
        for (const tag of Object.keys(APP_NAMES)) {
            assert.equal(names[tag].dir, LANGUAGES[tag].dir, tag);
            assert.equal(names[tag].value, APP_NAMES[tag]);
        }
    }
});
