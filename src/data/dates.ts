import type { DateOrder } from './types.ts';

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const NUMERIC_DATE = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})(?:\D.*)?$/;
const pad = (n: number) => String(n).padStart(2, '0');

function dayKey(year: number, month: number, day: number): string {
  if (month < 1 || month > 12 || day < 1) return '';
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return day > daysInMonth ? '' : `${year}-${pad(month)}-${pad(day)}`;
}

function monthNumber(name: string): number {
  return MONTHS.indexOf(name.slice(0, 3).toLowerCase()) + 1;
}

/** Decides between day-first and month-first from a whole column of dates such as 03/04/2024. */
export function detectDateOrder(values: Iterable<unknown>): {
  order: DateOrder | null;
  ambiguous: boolean;
} {
  let dmy = 0;
  let mdy = 0;
  let seen = false;
  for (const value of values) {
    if (value instanceof Date) continue;
    const match = NUMERIC_DATE.exec(String(value ?? '').trim());
    if (!match) continue;
    seen = true;
    if (Number(match[1]) > 12) dmy++;
    else if (Number(match[2]) > 12) mdy++;
  }
  const order = dmy === mdy ? null : dmy > mdy ? 'dmy' : 'mdy';
  return { order, ambiguous: seen && order === null };
}

/**
 * Normalizes a date to YYYY, YYYY-MM or YYYY-MM-DD, or '' when it cannot be read.
 * Excel dates are stored as UTC midnight, so UTC getters are required: local getters would move
 * 1 January to the previous year west of Greenwich. When `order` is null, a day/month date keeps
 * only its year, because the rest would be a guess.
 */
export function normalizeDate(input: unknown, order: DateOrder | null = null): string {
  if (input instanceof Date)
    return Number.isNaN(input.getTime()) ? '' : input.toISOString().slice(0, 10);
  const text = String(input ?? '').trim();
  if (!text) return '';
  if (/^[12]\d{3}(?:\.0+)?$/.test(text)) return text.slice(0, 4);

  let match =
    /^([12]\d{3})(?:[-/.] ?|年)(\d{1,2})(?:(?:[-/.] ?|月)(\d{1,2})日?(?:\D.*)?)?[.月]?$/.exec(text);
  if (match) {
    const [, year, month, day] = match;
    if (day) return dayKey(+year, +month, +day);
    return +month >= 1 && +month <= 12 ? `${year}-${pad(+month)}` : '';
  }
  match = /^([12]\d{3})(\d{2})(\d{2})$/.exec(text);
  if (match) return dayKey(+match[1], +match[2], +match[3]);

  match = NUMERIC_DATE.exec(text);
  if (match) {
    const [, first, second, year] = match;
    if (order === 'dmy') return dayKey(+year, +second, +first);
    if (order === 'mdy') return dayKey(+year, +first, +second);
    return year;
  }
  match = /^(\d{1,2})[ -]([a-z]{3,9})\.?,?[ -]([12]\d{3})/i.exec(text);
  if (match) return dayKey(+match[3], monthNumber(match[2]), +match[1]);
  match = /^([a-z]{3,9})\.? (\d{1,2}),? ([12]\d{3})/i.exec(text);
  if (match) return dayKey(+match[3], monthNumber(match[1]), +match[2]);
  match = /^([a-z]{3,9})\.?,?[ -]([12]\d{3})$/i.exec(text);
  if (match && monthNumber(match[1])) return `${match[2]}-${pad(monthNumber(match[1]))}`;

  match = /(?:^|\D)((?:1[5-9]|20)\d{2})(?:\D|$)/.exec(text);
  return match ? match[1] : '';
}

export function asYear(input: unknown): string {
  return normalizeDate(input).slice(0, 4);
}

/** First and last day covered by a YYYY, YYYY-MM or YYYY-MM-DD key, comparable as strings. */
export function dateSpan(key: string): [string, string] {
  if (key.length === 4) return [`${key}-01-01`, `${key}-12-31`];
  if (key.length === 7) return [`${key}-01`, `${key}-31`];
  return [key, key];
}
