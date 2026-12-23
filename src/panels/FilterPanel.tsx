import { useMemo, useState } from 'react';
import { formatCount } from '../data/format';
import { hasActiveFilters, NO_FILTERS, type Filters } from '../data/filters';
import type { Count } from '../data/stats';
import type { MappedPoint } from '../data/types';

const COLLAPSED = 12;

type Props = {
  points: MappedPoint[];
  shown: number;
  total: number;
  categories: Count[];
  colors: Map<string, string>;
  filters: Filters;
  hasCategoryColumn: boolean;
  onChange: (filters: Filters) => void;
  onToggleCategory: (category: string) => void;
};

export default function FilterPanel({
  points,
  shown,
  total,
  categories,
  colors,
  filters,
  hasCategoryColumn,
  onChange,
  onToggleCategory,
}: Props) {
  const [expanded, setExpanded] = useState(false);
  const dates = useMemo(() => {
    const keys = points.map((point) => point.dateKey).filter(Boolean);
    return {
      years: [...new Set(keys.map((key) => key.slice(0, 4)))].sort(),
      daily: keys.some((key) => key.length === 10),
      undated: points.length - keys.length,
    };
  }, [points]);
  const { years, daily, undated } = dates;
  const singleYear =
    filters.from && filters.from === filters.to && filters.from.length === 4 ? filters.from : '';
  const visible = expanded ? categories : categories.slice(0, COLLAPSED);

  return (
    <>
      <div className="filter-status">
        <p>
          Showing {formatCount(shown)} of {formatCount(total)} mapped rows
        </p>
        <button
          className="button small"
          disabled={!hasActiveFilters(filters)}
          onClick={() => onChange(NO_FILTERS)}
        >
          Clear filters
        </button>
      </div>

      <h3>Category</h3>
      {hasCategoryColumn ? (
        <>
          <div className="link-row">
            <button className="link" onClick={() => onChange({ ...filters, categories: null })}>
              All
            </button>
            <button className="link" onClick={() => onChange({ ...filters, categories: [] })}>
              None
            </button>
          </div>
          <ul className="checks group">
            {visible.map(({ label, count }) => (
              <li key={label}>
                <label className="check">
                  <input
                    type="checkbox"
                    checked={filters.categories?.includes(label) ?? true}
                    onChange={() => onToggleCategory(label)}
                  />
                  <span className="dot" style={{ background: colors.get(label) }} aria-hidden />
                  <span dir="auto">{label}</span>
                  <small>{formatCount(count)}</small>
                </label>
              </li>
            ))}
          </ul>
          {categories.length > COLLAPSED && (
            <button className="link" onClick={() => setExpanded(!expanded)}>
              {expanded ? 'Show fewer' : `Show all ${formatCount(categories.length)}`}
            </button>
          )}
        </>
      ) : (
        <p className="hint">Choose a category column under Columns to filter by it.</p>
      )}

      <h3>Date</h3>
      {years.length ? (
        <>
          <div className="group">
            <label className="field row">
              <span>Year</span>
              <select
                aria-label="Year"
                value={singleYear}
                onChange={(e) => onChange({ ...filters, from: e.target.value, to: e.target.value })}
              >
                <option value="">
                  {filters.from || filters.to ? 'Custom range' : 'All years'}
                </option>
                {years.map((year) => (
                  <option key={year}>{year}</option>
                ))}
              </select>
            </label>
            {(['from', 'to'] as const).map((bound) => (
              <label className="field row" key={bound}>
                <span>{bound === 'from' ? 'From' : 'To'}</span>
                {daily ? (
                  <input
                    type="date"
                    value={
                      filters[bound].length === 4
                        ? `${filters[bound]}${bound === 'from' ? '-01-01' : '-12-31'}`
                        : filters[bound]
                    }
                    onChange={(e) => onChange({ ...filters, [bound]: e.target.value })}
                  />
                ) : (
                  <select
                    value={filters[bound]}
                    onChange={(e) => onChange({ ...filters, [bound]: e.target.value })}
                  >
                    <option value="">Any</option>
                    {years.map((year) => (
                      <option key={year}>{year}</option>
                    ))}
                  </select>
                )}
              </label>
            ))}
          </div>
          {undated > 0 && (
            <p className="hint">
              {formatCount(undated)} mapped {undated === 1 ? 'row has' : 'rows have'} no readable
              date and {undated === 1 ? 'is' : 'are'} hidden while a date filter is set.
            </p>
          )}
        </>
      ) : (
        <p className="hint">Choose a date or year column under Columns to filter by time.</p>
      )}
    </>
  );
}
