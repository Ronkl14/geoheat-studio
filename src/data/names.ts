/** Invisible direction marks and byte order marks, common in Hebrew and Arabic spreadsheets. */
const INVISIBLE = /[\u200e\u200f\u061c\u202a-\u202e\u2066-\u2069\ufeff]/g;

export function stripInvisible(text: string): string {
  return text.replace(INVISIBLE, '');
}

const QUOTES = /["'`´‘’‚‛“”„ʹʻʼʾʿ′″׳״＇]/g;

/**
 * Makes different ways of typing one name equal: Tel Aviv-Yafo and "tel aviv yafo", ראש־העין and
 * ראש העין, Be’er and Be'er. Spelling differences such as Safed and Tzfat stay different.
 */
export function typographicKey(text: string): string {
  return stripInvisible(text)
    .normalize('NFC')
    .replace(QUOTES, "'")
    .replace(/[-‐-―־−_\s]+/g, ' ')
    .trim()
    .toLowerCase();
}

/** Looser form for comparing names: also ignores accents, vowel points, quotes and punctuation. */
export function foldName(text: string): string {
  return typographicKey(text)
    .replace(QUOTES, '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f\u0591-\u05c7]/g, '')
    .replace(/ß/g, 'ss')
    .replace(/[^\p{L}\p{N}\p{M}]+/gu, ' ')
    .trim();
}

export type NameMatch = 'exact' | 'similar' | 'different';

/** How well a name from a file agrees with the names a search result is known by. */
export function compareName(wanted: string, known: string[]): NameMatch {
  const target = foldName(wanted);
  if (!target) return 'different';
  let best: NameMatch = 'different';
  for (const name of known) {
    const candidate = foldName(name);
    if (candidate === target) return 'exact';
    if (candidate && isSimilar(target, candidate)) best = 'similar';
  }
  return best;
}

function isSimilar(a: string, b: string): boolean {
  // "Modiin" and "Modiin Maccabim Reut": one is the other plus further words.
  if (`${b} `.startsWith(`${a} `) || `${a} `.startsWith(`${b} `)) return true;
  const longest = Math.max(a.length, b.length);
  return longest >= 5 && editDistance(a, b) <= Math.max(1, Math.floor(longest * 0.25));
}

function editDistance(a: string, b: string): number {
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const current = [i];
    for (let j = 1; j <= b.length; j++)
      current[j] = Math.min(
        previous[j] + 1,
        current[j - 1] + 1,
        previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    previous = current;
  }
  return previous[b.length];
}

/** Whether most letters belong to a right-to-left script such as Hebrew or Arabic. */
export function isRightToLeft(text: string): boolean {
  const letters = text.match(/\p{L}/gu)?.length ?? 0;
  const rtl = text.match(/[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc]/g)?.length ?? 0;
  return rtl > letters / 2;
}
