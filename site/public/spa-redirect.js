// GitHub Pages serves 404.html for any path it doesn't have. Remember where
// the person was going so the app can open that screen (see site/main.ts).
// This is a file instead of an inline script so the Content Security Policy
// can refuse all inline scripts.
sessionStorage.setItem('redirect', location.href);
