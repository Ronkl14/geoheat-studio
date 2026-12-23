import { stripInvisible } from './names.ts';

/** Text of a cell as a person would expect to see it. Excel dates arrive as UTC Date objects. */
export function cellText(value: unknown): string {
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return '';
    const iso = value.toISOString();
    return iso.endsWith('T00:00:00.000Z') ? iso.slice(0, 10) : iso.slice(0, 16).replace('T', ' ');
  }
  return stripInvisible(String(value ?? '')).trim();
}

/** "Paris, Texas, United States", from whichever parts the file has. */
export function describePlace(at: { place: string; region: string; country: string }): string {
  return [at.place, at.region, at.country].filter(Boolean).join(', ');
}

export function formatCount(value: number): string {
  return value.toLocaleString('en-US');
}

export function formatValue(value: number): string {
  return value.toLocaleString('en-US', { maximumFractionDigits: 2 });
}

export function plural(count: number, singular: string, pluralForm = `${singular}s`): string {
  return `${formatCount(count)} ${count === 1 ? singular : pluralForm}`;
}
