// The installed app's name in each language, for the manifest. Browsers that
// don't know the "_localized" members show APP_NAME. The browser picks by its
// own language, not by the one chosen on the Info screen.
//
// Most are the local Scout motto. Russian isn't: "Будь готов" was also the
// Soviet Pioneers' call. Keep them short, since phones cut off long names.
//
// Imported by vite.config.ts, so keep this file free of imports: Vite's native
// config loader refuses the ones without an extension in languages.ts.
export const APP_NAME = 'Be Prepared';

export const APP_NAMES: { [tag: string]: string } = {
    ar: 'كن مستعدًا',
    de: 'Allzeit bereit',
    es: 'Siempre listo',
    fr: 'Toujours prêt',
    id: 'Selalu siap',
    ja: 'そなえよつねに',
    pt: 'Sempre pronto',
    ru: 'Наготове',
    tr: 'Daima hazır',
    vi: 'Luôn sẵn sàng',
    zh: '有备无患',
};

const RIGHT_TO_LEFT = ['ar'];

// The manifest members that name the app. Phones show short_name under the
// icon; left out, the PWA plugin would use the package name for it.
export function manifestNames() {
    const localized = Object.fromEntries(
        Object.entries(APP_NAMES).map(([tag, value]) => [
            tag,
            { value, dir: RIGHT_TO_LEFT.includes(tag) ? 'rtl' : 'ltr' },
        ])
    );

    return {
        name: APP_NAME,
        name_localized: localized,
        short_name: APP_NAME,
        short_name_localized: localized,
    };
}
