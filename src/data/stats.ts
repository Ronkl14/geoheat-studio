import { isInRange } from './coordinates.ts';
import type { MappedPoint, PointReason, PointWarning } from './types.ts';

export type Quality = {
  total: number;
  ready: number;
  unresolved: number;
  invalid: number;
  excluded: number;
  reasons: Partial<Record<PointReason, number>>;
  warnings: Partial<Record<PointWarning, number>>;
  /** Latitude is impossible but would be valid if the two columns were exchanged. */
  swapSuspected: boolean;
  /** Numbers far beyond degrees: probably metres in a national grid or UTM. */
  projectedSuspected: boolean;
};

export function assessQuality(points: MappedPoint[]): Quality {
  const quality: Quality = {
    total: points.length,
    ready: 0,
    unresolved: 0,
    invalid: 0,
    excluded: 0,
    reasons: {},
    warnings: {},
    swapSuspected: false,
    projectedSuspected: false,
  };
  let swappable = 0;
  let projected = 0;
  for (const point of points) {
    quality[point.status]++;
    if (point.reason) quality.reasons[point.reason] = (quality.reasons[point.reason] ?? 0) + 1;
    for (const warning of point.warnings)
      quality.warnings[warning] = (quality.warnings[warning] ?? 0) + 1;
    if (point.reason === 'out-of-range' && point.lat !== null && point.lng !== null) {
      if (isInRange(point.lng, 'latitude') && isInRange(point.lat, 'longitude')) swappable++;
      if (Math.abs(point.lat) > 1000 && Math.abs(point.lng) > 1000) projected++;
    }
  }
  // One typo is not a pattern, so ask for a meaningful share of the dataset.
  quality.swapSuspected = swappable > 0 && swappable >= points.length * 0.2;
  quality.projectedSuspected = projected > 0 && projected >= points.length * 0.5;
  return quality;
}

export type ValueStats = {
  count: number;
  sum: number;
  mean: number;
  median: number;
  min: number;
  max: number;
};

export function valueStats(points: MappedPoint[]): ValueStats | null {
  const values: number[] = [];
  let sum = 0;
  for (const { value } of points)
    if (value !== null) {
      values.push(value);
      sum += value;
    }
  if (!values.length) return null;
  values.sort((a, b) => a - b);
  const middle = values.length >> 1;
  return {
    count: values.length,
    sum,
    mean: sum / values.length,
    median: values.length % 2 ? values[middle] : (values[middle - 1] + values[middle]) / 2,
    min: values[0],
    max: values[values.length - 1],
  };
}

export type Count = { label: string; count: number };

export function countCategories(points: MappedPoint[]): Count[] {
  const counts = new Map<string, number>();
  for (const { category } of points) counts.set(category, (counts.get(category) ?? 0) + 1);
  return [...counts]
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}

const MAX_PERIODS = 36;

/** Records per year, or per month when the whole dataset falls within one year. Gaps are kept. */
export function countPeriods(points: MappedPoint[]): Count[] {
  const dated = points.filter((point) => point.dateKey);
  if (!dated.length) return [];
  const years = [...new Set(dated.map((point) => point.year))].sort();
  const monthly = years.length === 1 && dated.some((point) => point.dateKey.length >= 7);
  const counts = new Map<string, number>();
  if (monthly)
    for (let month = 1; month <= 12; month++)
      counts.set(`${years[0]}-${String(month).padStart(2, '0')}`, 0);
  else if (Number(years[years.length - 1]) - Number(years[0]) < MAX_PERIODS)
    for (let year = Number(years[0]); year <= Number(years[years.length - 1]); year++)
      counts.set(String(year), 0);
  for (const { dateKey } of dated) {
    const key = monthly ? dateKey.slice(0, 7) : dateKey.slice(0, 4);
    if (key.length === (monthly ? 7 : 4)) counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return [...counts]
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => a.label.localeCompare(b.label))
    .slice(-MAX_PERIODS);
}
