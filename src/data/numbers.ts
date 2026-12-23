import type { NumberFormat } from './types.ts';

/** Normalizes digits, minus signs and spaces that spreadsheets and locales use interchangeably. */
export function cleanNumericText(input: unknown): string {
  return String(input ?? '')
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06f0-\u06f9]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[\u2212\u2013]/g, '-')
    .replace(/[\u200e\u200f\u202a-\u202e]/g, '')
    .replace(/[\s\u00a0\u202f]+/g, ' ')
    .trim();
}

type Vote = NumberFormat | 'ambiguous' | null;

function vote(text: string): Vote {
  const dots = text.split('.').length - 1;
  const commas = text.split(',').length - 1;
  if (!dots && !commas) return null;
  if (dots && commas) return text.lastIndexOf('.') > text.lastIndexOf(',') ? 'dot' : 'comma';
  const separator = dots ? '.' : ',';
  const own: NumberFormat = dots ? 'dot' : 'comma';
  if (dots + commas > 1) return own === 'dot' ? 'comma' : 'dot'; // repeated: grouping
  const [whole, fraction] = text.split(separator);
  const looksGrouped = fraction.length === 3 && /^[+-]?[1-9]\d{0,2}$/.test(whole);
  return looksGrouped ? 'ambiguous' : own;
}

/**
 * Infers the decimal separator from a whole column, because a single "1,234" is ambiguous.
 * `ambiguous` is true when some values could be read either way and nothing settles it.
 */
export function detectNumberFormat(values: Iterable<unknown>): {
  format: NumberFormat;
  ambiguous: boolean;
} {
  let dot = 0;
  let comma = 0;
  let unclear = false;
  for (const value of values) {
    if (typeof value === 'number') continue;
    const result = vote(cleanNumericText(value).replace(/[ '’]/g, ''));
    if (result === 'dot') dot++;
    else if (result === 'comma') comma++;
    else if (result === 'ambiguous') unclear = true;
  }
  return { format: comma > dot ? 'comma' : 'dot', ambiguous: unclear && dot === 0 && comma === 0 };
}

const NUMBER = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i;

export function parseNumber(input: unknown, format?: NumberFormat): number | null {
  if (typeof input === 'number') return Number.isFinite(input) ? input : null;
  if (input instanceof Date || typeof input === 'boolean') return null;
  let text = cleanNumericText(input).replace(/ ?%$/, '');
  if (!text) return null;
  const decimal = format ?? detectNumberFormat([text]).format;
  const group = decimal === 'dot' ? ',' : '\\.';
  // Remove grouping separators only where they really group digits in threes.
  const grouped = new RegExp(`^([+-]?\\d{1,3})((?:[ '’${group}]\\d{3})+)(?=$|[^\\d])`);
  text = text.replace(grouped, (_, head: string, rest: string) => head + rest.replace(/\D/g, ''));
  if (decimal === 'comma') {
    if (text.includes('.')) return null;
    text = text.replace(',', '.');
  }
  if (!NUMBER.test(text)) return null;
  const number = Number(text);
  return Number.isFinite(number) ? number : null;
}
