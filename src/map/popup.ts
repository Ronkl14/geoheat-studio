import { cellText, formatValue } from '../data/format';
import type { MappedPoint, RawRow } from '../data/types';

const MAX_RECORDS = 25;

/**
 * Popup content built from DOM nodes. File content only ever reaches `textContent`, so markup in
 * a spreadsheet cell is shown as text and never executed.
 */
export function createPopup(
  points: MappedPoint[],
  rows: RawRow[],
  valueLabel: string,
  extraColumns: string[],
): HTMLElement {
  const root = document.createElement('div');
  root.className = 'popup';
  const add = (tag: string, text: string, parent: HTMLElement = root) => {
    const element = document.createElement(tag);
    element.textContent = text;
    parent.append(element);
    return element;
  };
  if (points.length > 1) add('p', `${points.length} records`).className = 'popup-count';
  for (const point of points.slice(0, MAX_RECORDS)) {
    const record = add('section', '');
    add(
      'h3',
      [point.place, point.country].filter(Boolean).join(', ') || `Row ${point.rowNumber}`,
      record,
    );
    const list = add('dl', '', record);
    const row = rows[point.id - 1] ?? {};
    const fields: [string, string][] = [
      [
        valueLabel,
        valueLabel ? (point.value === null ? 'No value' : formatValue(point.value)) : '',
      ],
      ['Category', point.category === 'All records' ? '' : point.category],
      ['Date', point.dateKey || point.date],
      ['Matched to', point.matchedName ?? ''],
      ...extraColumns.map((column): [string, string] => [column, cellText(row[column])]),
      ['Source row', String(point.rowNumber)],
    ];
    for (const [label, value] of fields) {
      if (!label || !value) continue;
      add('dt', label, list);
      add('dd', value, list);
    }
  }
  if (points.length > MAX_RECORDS)
    add('p', `and ${points.length - MAX_RECORDS} more. See the table for all records.`);
  return root;
}
