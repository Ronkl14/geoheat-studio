import { isInRange, parseCoordinate, type Axis } from './coordinates.ts';
import { normalizeDate } from './dates.ts';
import { cellText } from './format.ts';
import { parseNumber } from './numbers.ts';
import type { ColumnMapping, MappedColumn, RawRow } from './types.ts';

export type ColumnType = 'number' | 'date' | 'text' | 'empty';
export type ColumnProfile = {
  name: string;
  type: ColumnType;
  filled: number;
  samples: string[];
};

const SAMPLE_SIZE = 500;

const ALIASES: Record<MappedColumn, string[]> = {
  latitude: ['latitude', 'lat', 'decimal latitude', 'y', 'latitud', 'breitengrad', 'קו רוחב'],
  longitude: ['longitude', 'lon', 'lng', 'long', 'decimal longitude', 'x', 'longitud', 'längengrad', 'קו אורך'], // prettier-ignore
  place: [
    'place',
    'city',
    'location',
    'town',
    'settlement',
    'locality',
    'municipality',
    'village',
    'site',
    'place of collection',
    'address',
    'ciudad',
    'ville',
    'stadt',
    'עיר',
    'יישוב',
  ],
  country: ['country', 'nation', 'country code', 'country name', 'region', 'país', 'pays', 'land', 'מדינה'], // prettier-ignore
  value: [
    'value',
    'count',
    'cases',
    'intensity',
    'weight',
    'quantity',
    'total',
    'amount',
    'number',
    'individual count',
  ],
  category: ['category', 'species', 'animal species', 'type', 'group', 'class', 'kategorie'],
  date: [
    'date',
    'year',
    'collection date',
    'date of sample collection',
    'event date',
    'observed on',
    'timestamp',
    'month',
    'fecha',
    'datum',
    'תאריך',
  ],
};
/** Aliases too short or generic to be recognized inside a longer column name. */
const EXACT_ONLY = new Set(['x', 'y', 'long', 'land', 'number', 'type', 'class', 'month', 'total']);

/** "Collection_Date", "decimalLatitude" and "Latitude (WGS84)" all become plain lowercase words. */
function normalizeHeader(header: string): string {
  return header
    .normalize('NFC')
    .replace(/(\p{Ll})(\p{Lu})/gu, '$1 $2')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .toLowerCase();
}

function nonEmpty(rows: RawRow[], header: string, limit = SAMPLE_SIZE): unknown[] {
  const values: unknown[] = [];
  for (const row of rows) {
    if (cellText(row[header])) values.push(row[header]);
    if (values.length >= limit) break;
  }
  return values;
}

function share(values: unknown[], test: (value: unknown) => boolean): number {
  return values.length ? values.filter(test).length / values.length : 0;
}

export function profileColumns(headers: string[], rows: RawRow[]): ColumnProfile[] {
  return headers.map((name) => {
    const values = nonEmpty(rows, name);
    let type: ColumnType = 'text';
    if (!values.length) type = 'empty';
    else if (share(values, (v) => /^(1[89]|20)\d{2}$/.test(cellText(v))) >= 0.9) type = 'date';
    else if (share(values, (v) => parseNumber(v) !== null) >= 0.8) type = 'number';
    else if (share(values, (v) => normalizeDate(v) !== '') >= 0.8) type = 'date';
    let filled = 0;
    for (const row of rows) if (cellText(row[name])) filled++;
    return { name, type, filled, samples: [...new Set(values.map(cellText))].slice(0, 3) };
  });
}

/** Suggests a mapping from column names, checking the content when rows are given. */
export function guessMapping(headers: string[], rows: RawRow[] = []): ColumnMapping {
  const normalized = headers.map((header) => ({ header, words: normalizeHeader(header) }));
  const used = new Set<string>();

  const isAxis = (axis: Axis) => (header: string) => {
    const values = nonEmpty(rows, header);
    return (
      !values.length ||
      share(values, (v) => {
        const parsed = parseCoordinate(v, axis);
        return parsed !== null && isInRange(parsed, axis);
      }) >= 0.5
    );
  };
  const isNumeric = (header: string) => {
    const values = nonEmpty(rows, header);
    return !values.length || share(values, (v) => parseNumber(v) !== null) >= 0.5;
  };
  const find = (field: MappedColumn, accepts: (header: string) => boolean = () => true) => {
    const free = normalized.filter(({ header }) => !used.has(header));
    const candidates = [
      ...ALIASES[field].flatMap((alias) => free.filter(({ words }) => words === alias)),
      ...ALIASES[field]
        .filter((alias) => !EXACT_ONLY.has(alias))
        .flatMap((alias) => free.filter(({ words }) => ` ${words} `.includes(` ${alias} `))),
    ];
    const match = candidates.find(({ header }) => accepts(header))?.header ?? '';
    if (match) used.add(match);
    return match;
  };

  const latitude = find('latitude', isAxis('latitude'));
  const longitude = find('longitude', isAxis('longitude'));
  const date = find('date');
  const country = find('country');
  const place = find('place');
  const value = find('value', isNumeric);
  const category = find('category');
  return {
    mode: latitude && longitude ? 'coordinates' : 'places',
    latitude,
    longitude,
    place,
    country,
    value,
    category,
    date,
    numberFormat: 'auto',
    dateOrder: 'auto',
    excludeDuplicates: false,
  };
}

export function isMappingComplete(mapping: ColumnMapping): boolean {
  return mapping.mode === 'coordinates'
    ? Boolean(mapping.latitude && mapping.longitude)
    : Boolean(mapping.place);
}
