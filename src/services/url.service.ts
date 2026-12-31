// https://html.spec.whatwg.org/multipage/system-state.html#safelisted-scheme
const SAFELISTED_SCHEMES = [
    'bitcoin',
    'ftp',
    'ftps',
    'geo',
    'im',
    'irc',
    'ircs',
    'magnet',
    'mailto',
    'matrix',
    'mms',
    'news',
    'nntp',
    'openpgp4fpr',
    'sftp',
    'sip',
    'sms',
    'smsto',
    'ssh',
    'tel',
    'urn',
    'webcal',
    'wtai',
    'xmpp',
];
const OTHER_ALLOWED_SCHEMS = ['http', 'https'];
export class UrlService {
    isUrl(url: string) {
        // Schemes are case-insensitive, and alphanumeric QR codes can only
        // hold capital letters.
        const lower = url.toLowerCase();

        for (const protocol of [
            ...SAFELISTED_SCHEMES,
            ...OTHER_ALLOWED_SCHEMS,
        ]) {
            if (lower.startsWith(`${protocol}:`)) {
                return true;
            }
        }

        return false;
    }

    // The full address of a link, the way browsers write it. It can differ
    // from the scanned text: browsers drop line breaks and encode odd
    // characters, and a stranger's barcode can hide both.
    toAddress(url: string) {
        try {
            return new URL(url).href;
        } catch (_ignore) {
            // Not something a browser can open. Never pass on line breaks,
            // other control characters, or invisible ones that change the
            // direction of the text.
            return url.replace(
                /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069]/g,
                ''
            );
        }
    }
}
