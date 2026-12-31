import { ClipboardService } from './clipboard.service';
import { diOverride } from '../di';
import { ToastService } from './toast.service';
import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';

const toasts: string[] = [];
diOverride(ToastService, {
    popI18n: (id: string) => toasts.push(id),
} as unknown as ToastService);

const original = Object.getOwnPropertyDescriptor(globalThis, 'navigator')!;

function setup(clipboard?: { writeText?: (text: string) => Promise<void> }) {
    toasts.length = 0;
    Object.defineProperty(globalThis, 'navigator', {
        configurable: true,
        value: { clipboard },
    });

    return new ClipboardService();
}

afterEach(() => Object.defineProperty(globalThis, 'navigator', original));

test('copies the exact text and says so', async () => {
    const copied: string[] = [];
    const service = setup({
        writeText: async (text) => {
            copied.push(text);
        },
    });
    assert.equal(service.isAvailable(), true);
    await service.copy(' Name\n1.5, -2 ');
    assert.deepEqual(copied, [' Name\n1.5, -2 ']);
    assert.deepEqual(toasts, ['shared.copied']);
});

test('can say what was copied', async () => {
    const service = setup({ writeText: async () => {} });
    await service.copy('text', 'info.share.copied');
    assert.deepEqual(toasts, ['info.share.copied']);
});

test('only says it copied once the browser has', async () => {
    let finish = () => {};
    const service = setup({
        writeText: () => new Promise((resolve) => (finish = resolve)),
    });
    const copying = service.copy('text');
    assert.equal(toasts.length, 0);
    finish();
    await copying;
    assert.deepEqual(toasts, ['shared.copied']);
});

test('says so when the browser refuses', async () => {
    const service = setup({
        writeText: () => Promise.reject(new Error('NotAllowedError')),
    });
    await service.copy('text');
    assert.deepEqual(toasts, ['shared.copyFailed']);
});

for (const [name, clipboard] of [
    ['no clipboard', undefined],
    ['a clipboard that cannot write', {}],
] as const) {
    test(`says so when the page has ${name}`, async () => {
        const service = setup(clipboard);
        assert.equal(service.isAvailable(), false);
        await service.copy('text');
        assert.deepEqual(toasts, ['shared.copyFailed']);
    });
}
