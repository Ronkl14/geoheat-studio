import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, MapPin, X } from 'lucide-react';
import { describePlace, formatCount, formatValue } from '../data/format';
import { REASON_TEXT, STATUS_TEXT, WARNING_TEXT } from '../data/messages';
import type { MappedPoint } from '../data/types';
import type { RowSelection } from './QualitySummary';

const PAGE = 50;
const LABELS: Record<RowSelection, string> = {
  mapped: 'Mapped (filtered)',
  problems: 'Not on the map',
  warnings: 'Worth checking',
};

type Props = {
  /** All rows of the dataset, regardless of filters. */
  points: MappedPoint[];
  filtered: MappedPoint[];
  selection: RowSelection;
  onSelect: (selection: RowSelection) => void;
  onShowOnMap: (point: MappedPoint) => void;
  onClose: () => void;
};

export default function RecordsTable({
  points,
  filtered,
  selection,
  onSelect,
  onShowOnMap,
  onClose,
}: Props) {
  const lists = useMemo(
    () => ({
      mapped: filtered,
      problems: points.filter((point) => point.status !== 'ready'),
      warnings: points.filter((point) => point.warnings.length > 0),
    }),
    [points, filtered],
  );
  const rows = lists[selection];
  const pages = Math.max(1, Math.ceil(rows.length / PAGE));
  const [requested, setPage] = useState(0);
  const page = Math.min(requested, pages - 1);

  return (
    <section className="records" aria-label="Table of rows">
      <div className="records-bar">
        <fieldset className="segmented">
          <legend className="sr-only">Rows to list</legend>
          {(Object.keys(LABELS) as RowSelection[]).map((option) => (
            <label key={option}>
              <input
                type="radio"
                name="rows"
                checked={selection === option}
                onChange={() => {
                  onSelect(option);
                  setPage(0);
                }}
              />
              <span>
                {LABELS[option]} <small>{formatCount(lists[option].length)}</small>
              </span>
            </label>
          ))}
        </fieldset>
        <div className="pager">
          <span>
            Page {page + 1} of {formatCount(pages)}
          </span>
          <button className="icon-button" disabled={page === 0} onClick={() => setPage(page - 1)}>
            <ChevronLeft size={16} aria-label="Previous page" />
          </button>
          <button
            className="icon-button"
            disabled={page >= pages - 1}
            onClick={() => setPage(page + 1)}
          >
            <ChevronRight size={16} aria-label="Next page" />
          </button>
          <button className="icon-button" onClick={onClose}>
            <X size={16} aria-label="Close table" />
          </button>
        </div>
      </div>
      <div className="table-scroll" tabIndex={0} role="region" aria-label="Rows">
        <table>
          <thead>
            <tr>
              <th>Row</th>
              <th>Place</th>
              <th className="number">Latitude</th>
              <th className="number">Longitude</th>
              <th className="number">Value</th>
              <th>Category</th>
              <th>Date</th>
              <th>{selection === 'mapped' ? 'Map' : 'Status'}</th>
            </tr>
          </thead>
          <tbody>
            {rows.slice(page * PAGE, (page + 1) * PAGE).map((point) => (
              <tr key={point.id}>
                <td>{point.rowNumber}</td>
                <td>
                  <bdi>{describePlace(point)}</bdi>
                </td>
                <td className="number">{point.lat ?? ''}</td>
                <td className="number">{point.lng ?? ''}</td>
                <td className="number">{point.value === null ? '' : formatValue(point.value)}</td>
                <td>
                  <bdi>{point.category}</bdi>
                </td>
                <td>{point.dateKey || point.date}</td>
                <td>
                  {selection === 'mapped' ? (
                    <button className="link" onClick={() => onShowOnMap(point)}>
                      <MapPin size={14} aria-hidden /> Show
                      <span className="sr-only"> row {point.rowNumber}</span>
                    </button>
                  ) : (
                    [
                      point.status === 'ready' ? '' : STATUS_TEXT[point.status],
                      point.reason && REASON_TEXT[point.reason],
                      ...point.warnings
                        .filter((warning) => warning !== point.reason)
                        .map((warning) => WARNING_TEXT[warning]),
                    ]
                      .filter(Boolean)
                      .join('. ')
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length && <p className="empty-row">No rows in this list.</p>}
      </div>
    </section>
  );
}
