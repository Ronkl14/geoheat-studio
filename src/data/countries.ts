import { foldName } from './names.ts';

/** Languages in which country names are recognized, whatever language the browser uses. */
const LANGUAGES = ['en', 'he', 'ar', 'fr', 'de', 'es', 'pt', 'it', 'nl', 'hu', 'pl', 'cs', 'ro', 'sv', 'da', 'fi', 'el', 'tr', 'uk', 'ru', 'hi', 'bn', 'ja', 'zh', 'ko', 'id', 'vi', 'th', 'fa']; // prettier-ignore
/** Common names that the browser's own country lists do not contain. */
const EXTRA: Record<string, string> = {
  usa: 'us',
  'u s a': 'us',
  'u s': 'us',
  'united states of america': 'us',
  america: 'us',
  'great britain': 'gb',
  britain: 'gb',
  england: 'gb',
  scotland: 'gb',
  wales: 'gb',
  'northern ireland': 'gb',
  holland: 'nl',
  'czech republic': 'cz',
  'republic of ireland': 'ie',
  'russian federation': 'ru',
  'republic of korea': 'kr',
  uae: 'ae',
  turkey: 'tr',
  ארהב: 'us',
  אנגליה: 'gb',
};
/** Valid region codes that are not countries or territories with places to search for. */
const NOT_COUNTRIES = new Set(['AC', 'CP', 'CQ', 'DG', 'EA', 'EU', 'EZ', 'IC', 'QO', 'TA', 'UN', 'XA', 'XB', 'ZZ']); // prettier-ignore

function displayNames(language: string) {
  return new Intl.DisplayNames([language], { type: 'region', fallback: 'none' });
}

let codes: string[] | null = null;
/** Two-letter codes known to this browser, without outdated aliases such as DD for Germany. */
function countryCodes(): string[] {
  if (codes) return codes;
  codes = [];
  const names = displayNames('en');
  for (let i = 0; i < 26 * 26; i++) {
    const code = String.fromCharCode(65 + Math.floor(i / 26), 65 + (i % 26));
    if (NOT_COUNTRIES.has(code) || !names.of(code)) continue;
    if (new Intl.Locale(`und-${code}`).maximize().region === code) codes.push(code);
  }
  return codes;
}

let index: Map<string, string> | null = null;
function nameIndex(): Map<string, string> {
  if (index) return index;
  index = new Map(Object.entries(EXTRA));
  for (const code of countryCodes()) index.set(code.toLowerCase(), code.toLowerCase());
  index.set('uk', 'gb');
  for (const language of LANGUAGES) {
    const names = displayNames(language);
    for (const code of countryCodes()) {
      const name = foldName(names.of(code) ?? '');
      if (name && !index.has(name)) index.set(name, code.toLowerCase());
    }
  }
  return index;
}

/**
 * Lowercase two-letter code for a country written as a name or code: Israel, ישראל, IL.
 * Empty when it is not recognized, so that the caller can fall back to the text itself.
 */
export function countryCode(text: string): string {
  const key = foldName(text);
  return key ? (nameIndex().get(key) ?? '') : '';
}

export function countryName(code: string, language = 'en'): string {
  return (code && displayNames(language).of(code.toUpperCase())) || code;
}

export function countryOptions(): { code: string; name: string }[] {
  return countryCodes()
    .map((code) => ({ code: code.toLowerCase(), name: countryName(code) }))
    .sort((a, b) => a.name.localeCompare(b.name, 'en'));
}
