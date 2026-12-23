import { cellText } from '../data/format.ts';
import { REASON_TEXT } from '../data/messages.ts';
import type { ColumnMapping, MappedPoint, RawRow } from '../data/types.ts';

const quote = (text: string) => `"${text.replaceAll('"', '""')}"`;

/** Text starting with these characters would run as a formula when the CSV is opened in Excel. */
function safeText(value: unknown): string {
  const text = cellText(value);
  return /^[=+\-@\t\r]/.test(text) && !/^[+-]?[\d.,]+$/.test(text) ? `'${text}` : text;
}

const toCsv = (lines: unknown[][]) =>
  lines.map((line) => line.map((cell) => quote(safeText(cell))).join(',')).join('\r\n');

const STANDARD: [string, (point: MappedPoint) => unknown][] = [
  ['place', (p) => p.place],
  ['region', (p) => p.region],
  ['country', (p) => p.country],
  ['latitude', (p) => p.lat],
  ['longitude', (p) => p.lng],
  ['value', (p) => p.value],
  ['category', (p) => p.category],
  ['date', (p) => p.dateKey || p.date],
  ['status', (p) => p.status],
  ['matched_location', (p) => p.matchedName],
  ['source_row', (p) => p.rowNumber],
];

/** Mapped rows with standardized columns first, then every source column that was not mapped. */
export function createMappedCsv(
  points: MappedPoint[],
  rows: RawRow[] = [],
  headers: string[] = [],
  mapping?: ColumnMapping,
): string {
  const used = new Set<string>(
    mapping
      ? [
          mapping.place,
          mapping.region,
          mapping.country,
          mapping.value,
          mapping.category,
          mapping.date,
        ]
      : [],
  );
  if (mapping?.mode === 'coordinates') used.add(mapping.latitude).add(mapping.longitude);
  const extra = headers.filter((header) => !used.has(header));
  const reserved = new Set(STANDARD.map(([name]) => name));
  return toCsv([
    [
      ...STANDARD.map(([name]) => name),
      ...extra.map((h) => (reserved.has(h.toLowerCase()) ? `${h} (original)` : h)),
    ],
    ...points
      .filter((point) => point.status === 'ready')
      .map((point) => [
        ...STANDARD.map(([, read]) => read(point)),
        ...extra.map((header) => rows[point.id - 1]?.[header]),
      ]),
  ]);
}

/** Source rows that are not on the map, unchanged, with the reason, ready to be corrected. */
export function createProblemsCsv(
  points: MappedPoint[],
  rows: RawRow[],
  headers: string[],
): string {
  return toCsv([
    ['source_row', 'problem', ...headers],
    ...points
      .filter((point) => point.status !== 'ready')
      .map((point) => [
        point.rowNumber,
        point.reason ? REASON_TEXT[point.reason] : '',
        ...headers.map((header) => rows[point.id - 1]?.[header]),
      ]),
  ]);
}

export function downloadBlob(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  // Revoking immediately cancels the download in some browsers.
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** The byte order mark makes Excel read the file as UTF-8. */
export function downloadCsv(csv: string, name: string): void {
  downloadBlob(new Blob(['\ufeff', csv], { type: 'text/csv;charset=utf-8' }), name);
}
