import { first, map, shareReplay } from 'rxjs/operators';
import { LatLon } from '../datatypes/lat-lon';
import { Observable, ReplaySubject, Subject } from 'rxjs';

export interface City extends LatLon {
    ascii: string | null; // ASCII name
    name: string; // The preferred name/spelling
}

// Local names too different from the list's spelling to match by themselves,
// both written the way foldName() leaves them, without spaces.
const OTHER_NAMES: [string, string][] = [
    ['hochiminh', 'hochiminhcity'],
    ['saigon', 'hochiminhcity'],
    ['thanhphohochiminh', 'hochiminhcity'],
    ['tphochiminh', 'hochiminhcity'],
    ['tphcm', 'hochiminhcity'],
];

// Reduces a name to plain lower case words, so "İstanbul" finds Istanbul and
// "Jalal Abad" finds Jalal-Abad. Not toLocaleLowerCase(): the result must not
// depend on the phone's language.
export function foldName(name: string) {
    return (
        name
            .normalize('NFD')
            .replace(/\p{M}/gu, '')
            .toLowerCase()
            // Letters that don't decompose into a base letter and a mark.
            .replace(/ı/g, 'i')
            .replace(/[đð]/g, 'd')
            .replace(/ł/g, 'l')
            .replace(/[^\p{L}\p{N}]+/gu, ' ')
            .trim()
    );
}

// "Hà Nội" is listed as Hanoi, so spaces may differ too.
function withoutSpaces(folded: string) {
    return folded.replace(/ /g, '');
}

export class CitiesService {
    private _citiesSubject?: ReplaySubject<City[]>;
    private _nameMapObservable?: Observable<Map<string, City>>;

    getCityByName(name: string) {
        return this.getNameMapObservable().pipe(
            map((cities) => {
                // Some keyboards type an accent as a separate character.
                const typed = name.normalize('NFC').trim().replace(/\s+/g, ' ');
                const folded = foldName(name);
                const city =
                    cities.get(typed.toLowerCase()) ||
                    cities.get(folded) ||
                    cities.get(withoutSpaces(folded));

                return city
                    ? {
                          ...city,
                      }
                    : null;
            })
        );
    }

    getCitiesObservable() {
        if (!this._citiesSubject) {
            const citiesSubject = new ReplaySubject<City[]>(1);
            this._loadCities(citiesSubject);
            this._citiesSubject = citiesSubject;
        }

        return this._citiesSubject.asObservable().pipe(first());
    }

    getNameMapObservable() {
        if (!this._nameMapObservable) {
            this._nameMapObservable = this.getCitiesObservable().pipe(
                map((cities) => {
                    const map = new Map<string, City>();

                    for (const city of cities) {
                        map.set(city.name.toLowerCase(), city);

                        if (city.ascii) {
                            map.set(city.ascii.toLowerCase(), city);
                        }
                    }

                    // Folded names only fill gaps, so typing a name exactly
                    // still tells San José from San Jose. Spaces go last, so
                    // "Co Do" is Cờ Đỏ and not Codó.
                    const addMissing = (key: string, city?: City) => {
                        if (city && !map.has(key)) {
                            map.set(key, city);
                        }
                    };

                    const folded: [string, City][] = [];

                    for (const city of cities) {
                        folded.push([foldName(city.name), city]);

                        if (city.ascii) {
                            folded.push([foldName(city.ascii), city]);
                        }
                    }

                    for (const [key, city] of folded) {
                        addMissing(key, city);
                    }

                    for (const [key, city] of folded) {
                        addMissing(withoutSpaces(key), city);
                    }

                    for (const [other, listed] of OTHER_NAMES) {
                        addMissing(other, map.get(listed));
                    }

                    return map;
                }),
                shareReplay(1)
            );
        }

        return this._nameMapObservable!;
    }

    private _convertCoord(text: string) {
        let value = 0;
        let base = 1;

        for (const letter of text.split('')) {
            base /= 92;
            value += (letter.charCodeAt(0) - 33) * base;
        }

        return value * 360;
    }

    private _convertTextToCities(text: string) {
        const lines = text.split('\n').filter((line) => line.length > 8);

        return lines.map((line) => {
            const latText = line.substr(0, 4);
            const lonText = line.substr(4, 4);
            const names = line.substr(8).split('|');
            const city = {
                lat: this._convertCoord(latText) - 90,
                lon: this._convertCoord(lonText) - 180,
                name: names[0],
                ascii: names[1] || null,
            };

            return city;
        });
    }

    private _loadCities(subject: Subject<City[]>) {
        fetch('/cities.txt')
            .then((response) => {
                // An error page would decode as nonsense cities.
                if (!response.ok) {
                    throw new Error(`City list: HTTP ${response.status}`);
                }

                return response.text();
            })
            .then(
                (text) => {
                    const cities = this._convertTextToCities(text);
                    subject.next(cities);
                },
                (error) => {
                    console.error(error);

                    // Forget the failure so the next search downloads the
                    // list again instead of failing for the whole session.
                    if (this._citiesSubject === subject) {
                        this._citiesSubject = undefined;
                        this._nameMapObservable = undefined;
                    }

                    subject.next([]);
                }
            );
    }
}
