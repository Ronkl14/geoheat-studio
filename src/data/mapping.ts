import { countryCode } from './countries.ts';
import { isInRange, parseCoordinate } from './coordinates.ts';
import { detectDateOrder, normalizeDate } from './dates.ts';
import { cellText } from './format.ts';
import { typographicKey } from './names.ts';
import { detectNumberFormat, parseNumber } from './numbers.ts';
import type {
  ColumnMapping,
  DateOrder,
  MappedPoint,
  NumberFormat,
  PlaceMatches,
  PointReason,
  PointWarning,
  RawRow,
} from './types.ts';

export const NO_CATEGORY = '(No category)';
export const ALL_RECORDS = 'All records';

/**
 * Rows that name the same place share one key, so a confirmed match applies to all of them.
 * Israel, ישראל and IL count as the same country; a different region is a different place.
 */
export function placeKey(place: string, country: string, region = ''): string {
  return JSON.stringify([
    typographicKey(place),
    countryCode(country) || typographicKey(country),
    typographicKey(region),
  ]);
}

export type ResolvedFormats = {
  number: NumberFormat;
  numberAmbiguous: boolean;
  dateOrder: DateOrder | null;
  dateAmbiguous: boolean;
};

export function resolveFormats(rows: RawRow[], mapping: ColumnMapping): ResolvedFormats {
  const column = (name: string) => (name ? rows.map((row) => row[name]) : []);
  const number =
    mapping.numberFormat === 'auto'
      ? detectNumberFormat(column(mapping.value))
      : { format: mapping.numberFormat, ambiguous: false };
  const date =
    mapping.dateOrder === 'auto'
      ? detectDateOrder(column(mapping.date))
      : { order: mapping.dateOrder, ambiguous: false };
  return {
    number: number.format,
    numberAmbiguous: number.ambiguous,
    dateOrder: date.order,
    dateAmbiguous: date.ambiguous,
  };
}

type Position = {
  lat: number | null;
  lng: number | null;
  status: 'ready' | 'unresolved' | 'invalid';
  reason?: PointReason;
};

function readPosition(row: RawRow, mapping: ColumnMapping, place: string): Position {
  const none = { lat: null, lng: null };
  if (mapping.mode === 'places')
    return place
      ? { ...none, status: 'unresolved', reason: 'needs-place-match' }
      : { ...none, status: 'invalid', reason: 'missing-place' };

  const latText = cellText(row[mapping.latitude]);
  const lngText = cellText(row[mapping.longitude]);
  // A row with no coordinates at all can still be placed by name. A row with wrong ones cannot.
  if (!latText && !lngText && place)
    return { ...none, status: 'unresolved', reason: 'needs-place-match' };
  if (!latText || !lngText) return { ...none, status: 'invalid', reason: 'missing-coordinates' };
  const lat = parseCoordinate(row[mapping.latitude], 'latitude');
  const lng = parseCoordinate(row[mapping.longitude], 'longitude');
  if (lat === null || lng === null)
    return { lat, lng, status: 'invalid', reason: 'unreadable-coordinates' };
  if (!isInRange(lat, 'latitude') || !isInRange(lng, 'longitude'))
    return { lat, lng, status: 'invalid', reason: 'out-of-range' };
  return { lat, lng, status: 'ready' };
}

export function mapRows(
  rows: RawRow[],
  mapping: ColumnMapping,
  rowNumbers?: number[],
): MappedPoint[] {
  const formats = resolveFormats(rows, mapping);
  const seen = new Set<string>();
  return rows.map((row, index) => {
    const text = (column: string) => (column ? cellText(row[column]) : '');
    const place = text(mapping.place);
    const position = readPosition(row, mapping, place);
    const warnings: PointWarning[] = [];

    let value: number | null = 1;
    if (mapping.value) {
      value = parseNumber(row[mapping.value], formats.number);
      if (value === null) warnings.push(text(mapping.value) ? 'unreadable-value' : 'missing-value');
      else if (value < 0) warnings.push('negative-value');
    }
    const dateKey = mapping.date ? normalizeDate(row[mapping.date], formats.dateOrder) : '';
    if (text(mapping.date) && !dateKey) warnings.push('unreadable-date');
    if (position.status === 'ready' && position.lat === 0 && position.lng === 0)
      warnings.push('zero-coordinates');

    const signature = JSON.stringify(Object.values(row).map(cellText));
    const duplicate = seen.has(signature);
    seen.add(signature);
    if (duplicate) warnings.push('duplicate');
    const excluded = duplicate && mapping.excludeDuplicates;

    return {
      id: index + 1,
      rowNumber: rowNumbers?.[index] ?? index + 2,
      ...position,
      ...(excluded ? { status: 'excluded' as const, reason: 'duplicate' as const } : {}),
      place,
      region: text(mapping.region),
      country: text(mapping.country),
      value,
      category: mapping.category ? text(mapping.category) || NO_CATEGORY : ALL_RECORDS,
      date: text(mapping.date),
      dateKey,
      year: dateKey.slice(0, 4),
      warnings,
    };
  });
}

/** Applies user-confirmed locations. Rows without a confirmed match are left unresolved. */
export function applyPlaceMatches(points: MappedPoint[], matches: PlaceMatches): MappedPoint[] {
  if (!Object.keys(matches).length) return points;
  return points.map((point) => {
    if (point.status !== 'unresolved') return point;
    const key = placeKey(point.place, point.country, point.region);
    const match = Object.hasOwn(matches, key) ? matches[key] : undefined;
    if (!match) return point;
    return {
      ...point,
      lat: match.lat,
      lng: match.lng,
      matchedName: match.name,
      status: 'ready',
      reason: undefined,
    };
  });
}

export type PlaceGroup = {
  key: string;
  place: string;
  region: string;
  country: string;
  count: number;
};

/** Unique unresolved places, most frequent first so that effort goes where it matters. */
export function pendingPlaces(points: MappedPoint[]): PlaceGroup[] {
  const groups = new Map<string, PlaceGroup>();
  for (const point of points) {
    if (point.status !== 'unresolved') continue;
    const key = placeKey(point.place, point.country, point.region);
    const group = groups.get(key);
    if (group) group.count++;
    else {
      const { place, region, country } = point;
      groups.set(key, { key, place, region, country, count: 1 });
    }
  }
  return [...groups.values()].sort((a, b) => b.count - a.count);
}
