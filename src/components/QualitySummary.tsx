import { formatCount, plural } from '../data/format';
import { REASON_TEXT, WARNING_TEXT } from '../data/messages';
import type { Quality } from '../data/stats';
import type { ColumnMapping, PointReason, PointWarning } from '../data/types';
import Notice from './Notice';

export type RowSelection = 'mapped' | 'problems' | 'warnings';
type Props = {
  quality: Quality;
  mapping: ColumnMapping;
  onChange: (change: Partial<ColumnMapping>) => void;
  onShowRows: (selection: RowSelection) => void;
  onResolvePlaces: () => void;
};

/** What happened to every imported row: where it went, and why. */
export default function QualitySummary({
  quality,
  mapping,
  onChange,
  onShowRows,
  onResolvePlaces,
}: Props) {
  const { total, ready, unresolved, invalid, excluded, reasons, warnings } = quality;
  const parts = [
    { name: 'on the map', count: ready, tone: 'good' },
    { name: 'need a place match', count: unresolved, tone: 'pending' },
    { name: 'cannot be mapped', count: invalid, tone: 'bad' },
    { name: 'left out as duplicates', count: excluded, tone: 'muted' },
  ].filter(({ count }) => count > 0);
  const problems = Object.entries(reasons) as [PointReason, number][];
  const checks = Object.entries(warnings) as [PointWarning, number][];
  const duplicates = warnings.duplicate ?? 0;

  return (
    <section className="quality" aria-labelledby="quality-title">
      <h3 id="quality-title">What happened to your {plural(total, 'row')}</h3>
      <div className="quality-bar" aria-hidden>
        {parts.map(({ name, count, tone }) => (
          <span key={name} className={tone} style={{ flexGrow: count }} />
        ))}
      </div>
      <ul className="quality-parts">
        {parts.map(({ name, count, tone }) => (
          <li key={name}>
            <span className={`swatch ${tone}`} aria-hidden />
            <b>{formatCount(count)}</b> {name}
          </li>
        ))}
      </ul>

      {quality.swapSuspected && mapping.mode === 'coordinates' && (
        <Notice tone="warning">
          Many latitudes are impossible but would be valid longitudes. The two columns may be the
          wrong way round.
          <button
            className="link"
            onClick={() => onChange({ latitude: mapping.longitude, longitude: mapping.latitude })}
          >
            Swap latitude and longitude
          </button>
        </Notice>
      )}
      {quality.projectedSuspected && (
        <Notice tone="warning">
          These coordinates look like metres in a projected system (such as UTM or a national grid).
          Convert them to WGS 84 latitude and longitude in degrees first.
        </Notice>
      )}
      {problems.length > 0 && (
        <>
          <h4>Not on the map</h4>
          <ul className="issues">
            {problems.map(([reason, count]) => (
              <li key={reason}>
                <b>{formatCount(count)}</b>
                <span>{REASON_TEXT[reason]}</span>
              </li>
            ))}
          </ul>
          <div className="link-row">
            <button className="link" onClick={() => onShowRows('problems')}>
              Show these rows
            </button>
            {unresolved > 0 && (
              <button className="link" onClick={onResolvePlaces}>
                Match places
              </button>
            )}
          </div>
        </>
      )}
      {checks.length > 0 && (
        <>
          <h4>Worth checking</h4>
          <ul className="issues">
            {checks.map(([warning, count]) => (
              <li key={warning}>
                <b>{formatCount(count)}</b>
                <span>{WARNING_TEXT[warning]}</span>
              </li>
            ))}
          </ul>
          <button className="link" onClick={() => onShowRows('warnings')}>
            Show these rows
          </button>
        </>
      )}
      {duplicates > 0 && (
        <label className="check">
          <input
            type="checkbox"
            checked={mapping.excludeDuplicates}
            onChange={(e) => onChange({ excludeDuplicates: e.target.checked })}
          />
          Leave out exact duplicate rows
        </label>
      )}
    </section>
  );
}
