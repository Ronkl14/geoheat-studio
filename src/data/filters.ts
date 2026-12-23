import { dateSpan } from './dates.ts';
import type { MappedPoint } from './types.ts';

export type Filters = {
  /** Selected categories, or null for all of them. */
  categories: string[] | null;
  /** Inclusive bounds as YYYY, YYYY-MM or YYYY-MM-DD. Empty means unbounded. */
  from: string;
  to: string;
};

export const NO_FILTERS: Filters = { categories: null, from: '', to: '' };

export function hasActiveFilters(filters: Filters): boolean {
  return filters.categories !== null || Boolean(filters.from || filters.to);
}

/**
 * Records without a readable date are left out as soon as a date bound is set. A record that
 * only states a year matches when the whole year lies within the bounds.
 */
export function filterPoints(points: MappedPoint[], filters: Filters): MappedPoint[] {
  if (!hasActiveFilters(filters)) return points;
  const categories = filters.categories && new Set(filters.categories);
  const from = filters.from ? dateSpan(filters.from)[0] : '';
  const to = filters.to ? dateSpan(filters.to)[1] : '';
  return points.filter((point) => {
    if (categories && !categories.has(point.category)) return false;
    if (!from && !to) return true;
    if (!point.dateKey) return false;
    const [start, end] = dateSpan(point.dateKey);
    return (!from || start >= from) && (!to || end <= to);
  });
}
