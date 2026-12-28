import { defineConfig, Plugin } from 'vite';
import { execSync } from 'child_process';
import minifyHTML from '@lit-labs/rollup-plugin-minify-html-literals';
import { resolve } from 'path';
import simpleHtmlPlugin from 'vite-plugin-simple-html';
import { VitePWA } from 'vite-plugin-pwa';
import { contentSecurityPolicyScript } from './src/content-security-policy-script.ts';

// The git commit, shown in Info.
function gitCommit() {
    try {
        return execSync('git rev-parse HEAD', { encoding: 'utf8' }).trim();
    } catch (_ignore) {
        return 'unknown';
    }
}

// Writes csp.js, which adds the Content Security Policy (see
// src/content-security-policy-script.ts), and loads it first on every page,
// right after the character set. Not in the dev server, whose live
// reloading needs a WebSocket and inline scripts.
function contentSecurityPolicy(): Plugin {
    const tag = '<script src="/csp.js"></script>';

    return {
        name: 'content-security-policy',
        apply: 'build',
        generateBundle() {
            this.emitFile({
                type: 'asset',
                fileName: 'csp.js',
                source: contentSecurityPolicyScript(),
            });
        },
        transformIndexHtml: {
            order: 'post',
            handler: (html) => {
                const after = [/<meta charset="[^"]*"\s*\/?>/i, /<head>/i].find(
                    (pattern) => pattern.test(html)
                );

                return after
                    ? html.replace(after, (match) => match + tag)
                    : tag + html;
            },
        },
    };
}

// https://vitejs.dev/config/
export default defineConfig({
    build: {
        emptyOutDir: true,
        outDir: '../dist',
        rollupOptions: {
            input: {
                index: resolve(__dirname, 'site/index.html'),
                404: resolve(__dirname, 'site/404.html'),
            },
        },
        target: 'es6',
        minify: 'esbuild',
    },
    esbuild: {
        mangleProps: /^_/,
    },
    clearScreen: false,
    define: {
        __BE_PREPARED_VERSION__: JSON.stringify(gitCommit()),
        __BUILD_DATE__: JSON.stringify(new Date().toISOString()),
        __NODE_VERSION__: JSON.stringify(process.version),
        __HOST_PLATFORM__: JSON.stringify(process.platform),
        __HOST_ARCH__: JSON.stringify(process.arch),
        __WEBSITE__: "'https://be-prepared.github.io/'",
    },
    optimizeDeps: {
        exclude: ['@undecaf/zbar-wasm'],
    },
    plugins: [
        contentSecurityPolicy(),
        minifyHTML(), // Also minifies CSS
        simpleHtmlPlugin({
            minify: true,
        }),
        VitePWA({
            manifest: {
                // Renamed whenever the artwork changes: see iconVersion in
                // pwa-assets.config.ts.
                icons: [
                    {
                        src: 'pwa-64x64-v2.png',
                        sizes: '64x64',
                        type: 'image/png',
                    },
                    {
                        src: 'pwa-192x192-v2.png',
                        sizes: '192x192',
                        type: 'image/png',
                    },
                    {
                        src: 'pwa-512x512-v2.png',
                        sizes: '512x512',
                        type: 'image/png',
                    },
                    {
                        src: 'maskable-icon-512x512-v2.png',
                        sizes: '512x512',
                        type: 'image/png',
                        purpose: 'maskable',
                    },
                ],
                name: 'Be Prepared',
                // Phones show this one under the icon. Left out, the plugin uses
                // the package name, "be-prepared".
                short_name: 'Be Prepared',
                protocol_handlers: [
                    {
                        // This one should work because it is safelisted, but ...
                        protocol: 'geo',
                        url: '/location-add/%s',
                    },
                    {
                        // ... this one is what actually works. No harm in both existing.
                        protocol: 'web+geo',
                        url: '/location-add/%s',
                    },
                ],
                theme_color: '#000000',
            },
            registerType: 'prompt',
            workbox: {
                // Everything the app needs offline, including the city list
                // for Sun & Moon and the WASM barcode reader that iPhones
                // (no native barcode reader) depend on.
                globPatterns: ['**/*.{js,mjs,css,html,svg,xml,txt,wasm,png,ico}'],
            },
        }),
    ],
    root: 'site',
    server: {
        allowedHosts: true,
        host: true,
        port: 8080,
        strictPort: true,
    },
});
