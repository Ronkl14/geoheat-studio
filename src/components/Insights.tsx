import { useMemo, useState } from 'react';
import { formatCount, formatValue } from '../data/format';
import { countCategories, countPeriods, valueStats } from '../data/stats';
import type { ColumnMapping, MappedPoint } from '../data/types';
import type { ViewBounds } from './MapView';

const TOP = 8;

type Props = {
  points: MappedPoint[];
  mapping: ColumnMapping;
  view: ViewBounds | null;
  colors: Map<string, string>;
};

/** Summary of what is currently shown, for the whole selection or only the visible map area. */
export default function Insights({ points, mapping, view, colors }: Props) {
  const [scope, setScope] = useState<'all' | 'view'>('all');
  const scoped = useMemo(() => {
    if (scope === 'all' || !view) return points;
    return points.filter(
      ({ lat, lng }) =>
        lat !== null &&
        lng !== null &&
        lat >= view.south &&
        lat <= view.north &&
        lng >= view.west &&
        lng <= view.east,
    );
  }, [points, scope, view]);
  const { stats, categories, periods, locations } = useMemo(
    () => ({
      stats: mapping.value ? valueStats(scoped) : null,
      categories: mapping.category ? countCategories(scoped) : [],
      periods: mapping.date ? countPeriods(scoped) : [],
      locations: new Set(scoped.map(({ lat, lng }) => `${lat},${lng}`)).size,
    }),
    [scoped, mapping.value, mapping.category, mapping.date],
  );
  const topCategory = Math.max(1, ...categories.slice(0, TOP).map(({ count }) => count));
  const topPeriod = Math.max(1, ...periods.map(({ count }) => count));

  return (
    <aside className="insights" aria-label="Summary">
      <fieldset className="segmented">
        <legend className="sr-only">Summarize</legend>
        {(['all', 'view'] as const).map((option) => (
          <label key={option}>
            <input
              type="radio"
              name="scope"
              checked={scope === option}
              onChange={() => setScope(option)}
            />
            <span>{option === 'all' ? 'All shown' : 'Visible area'}</span>
          </label>
        ))}
      </fieldset>
      <dl className="figures">
        <div>
          <dt>Mapped rows</dt>
          <dd>{formatCount(scoped.length)}</dd>
        </div>
        <div>
          <dt>Locations</dt>
          <dd>{formatCount(locations)}</dd>
        </div>
      </dl>
      {stats && (
        <section>
          <h2 dir="auto">{mapping.value}</h2>
          <dl className="stats">
            {(
              [
                ['Total', stats.sum],
                ['Mean', stats.mean],
                ['Median', stats.median],
                ['Lowest', stats.min],
                ['Highest', stats.max],
              ] as const
            ).map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{formatValue(value)}</dd>
              </div>
            ))}
          </dl>
          {stats.count < scoped.length && (
            <p className="hint">
              {formatCount(scoped.length - stats.count)} without a readable value not included.
            </p>
          )}
        </section>
      )}
      {categories.length > 0 && (
        <section>
          <h2>
            Rows by <span dir="auto">{mapping.category}</span>
          </h2>
          <ul className="bars">
            {categories.slice(0, TOP).map(({ label, count }) => (
              <li key={label}>
                <span dir="auto" title={label}>
                  {label}
                </span>
                <b>{formatCount(count)}</b>
                <i
                  style={{
                    width: `${(count / topCategory) * 100}%`,
                    background: colors.get(label),
                  }}
                  aria-hidden
                />
              </li>
            ))}
          </ul>
          {categories.length > TOP && (
            <p className="hint">and {formatCount(categories.length - TOP)} more categories</p>
          )}
        </section>
      )}
      {periods.length > 1 && (
        <section>
          <h2>Rows by {periods[0].label.length === 4 ? 'year' : 'month'}</h2>
          <ol className="columns">
            {periods.map(({ label, count }, index) => (
              <li key={label} title={`${label}: ${formatCount(count)}`}>
                {periods.length <= 6 && <b>{formatCount(count)}</b>}
                {periods.length > 6 && (
                  <span className="sr-only">
                    {label}: {formatCount(count)}
                  </span>
                )}
                <i style={{ height: `${(count / topPeriod) * 64}px` }} aria-hidden />
                <span aria-hidden={periods.length > 6}>
                  {periods.length <= 6 || index === 0 || index === periods.length - 1 ? label : ''}
                </span>
              </li>
            ))}
          </ol>
        </section>
      )}
    </aside>
  );
}
