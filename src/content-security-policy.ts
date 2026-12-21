// The Eruda debug console, loaded only when asked for (see site/main.ts).
// Pinned with a hash so a changed or compromised CDN file can't run with the
// app's permissions. To upgrade, change the version and replace the hash with
// the output of:
// curl -sL <src> | openssl dgst -sha384 -binary | openssl base64 -A
export const ERUDA_SRC = 'https://cdn.jsdelivr.net/npm/eruda@3.4.3/eruda.js';
export const ERUDA_INTEGRITY =
    'sha384-weDBY9jeIj4NqaiZF9f6PMAMMY4lIu+0CAI+TjBIE73RctCQOxDoEHltYnstRszI';

// The Content Security Policy, added to every page as a <meta> tag by the
// build (GitHub Pages can't send headers). It also enforces the promise
// that the app makes no network requests: connect-src only allows the
// app's own files. Each source is here because something needs it.
export const CONTENT_SECURITY_POLICY = [
    "default-src 'self'",
    // The ZBar barcode reader is WebAssembly. The only outside script is
    // the pinned debug console, allowed by its exact URL. Without
    // 'unsafe-eval', the console can't run JavaScript typed into it; logs,
    // elements, and storage still work.
    `script-src 'self' 'wasm-unsafe-eval' ${ERUDA_SRC}`,
    // Component styles, the toast styles, and positions set from code
    // (gauges, bubbles, translated help text) are inline.
    "style-src 'self' 'unsafe-inline'",
    // data: for images read from NFC tags, blob: for files received with
    // File Transfer.
    "img-src 'self' data: blob:",
    // The debug console's icon fonts are data: URIs.
    "font-src 'self' data:",
    // Video and audio received with File Transfer. Cameras use srcObject,
    // which needs no source.
    "media-src 'self' blob:",
    "connect-src 'self'",
    // The service worker.
    "worker-src 'self'",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
].join('; ');
