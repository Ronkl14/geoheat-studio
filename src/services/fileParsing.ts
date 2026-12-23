import Papa from 'papaparse';
import readWorkbook from 'read-excel-file/universal-single-thread';
import { cellText } from '../data/format.ts';
import type { Dataset, RawRow } from '../data/types.ts';

export type ImportOptions = { sheet?: string; encoding?: string };
export type ParsedFile = Pick<Dataset, 'headers' | 'rows' | 'rowNumbers' | 'notices' | 'source'>;

export const MAX_FILE_BYTES = 50 * 1024 * 1024;

/** An import problem with a message that is meant to be shown to the user as is. */
export class ImportError extends Error {}

const isBlank = (value: unknown) => cellText(value) === '';

function listRows(numbers: number[]): string {
  const shown = numbers.slice(0, 5).join(', ');
  const rest = numbers.length - 5;
  return `${numbers.length === 1 ? 'row' : 'rows'} ${shown}${rest > 0 ? ` and ${rest} more` : ''}`;
}

/** Turns a grid of cells into records, repairing headers in ways that are reported, not hidden. */
export function buildTable(grid: unknown[][]): Omit<ParsedFile, 'source'> {
  const notices: string[] = [];
  const headerIndex = grid.findIndex((row) => row.some((cell) => !isBlank(cell)));
  const body = grid
    .map((cells, index) => ({ cells, rowNumber: index + 1 }))
    .slice(headerIndex + 1)
    .filter(({ cells }) => cells.some((cell) => !isBlank(cell)));
  if (headerIndex < 0) throw new ImportError('The file is empty.');
  if (!body.length)
    throw new ImportError(
      'Only one row was found. The file needs a row of column names followed by at least one row of data.',
    );

  const headerCells = grid[headerIndex];
  const width = headerCells.length;
  const columns: { index: number; name: string }[] = [];
  const taken = new Set(headerCells.map(cellText));
  const seen = new Set<string>();
  for (let index = 0; index < width; index++) {
    let name = cellText(headerCells[index]);
    if (!name) {
      if (body.every(({ cells }) => isBlank(cells[index]))) continue;
      name = `Column ${index + 1}`;
      while (taken.has(name)) name += ' (unnamed)';
      taken.add(name);
      notices.push(`Column ${index + 1} has no name in the file and is shown as "${name}".`);
    } else if (seen.has(name)) {
      const original = name;
      for (let copy = 2; taken.has(name); copy++) name = `${original} (${copy})`;
      taken.add(name);
      notices.push(
        `The column name "${original}" is repeated. The later one is shown as "${name}".`,
      );
    }
    seen.add(name);
    columns.push({ index, name });
  }
  if (headerCells.every((c) => /^[-+]?[\d.,]+$/.test(cellText(c))))
    notices.push(
      'The first row contains only numbers. If it is data, add a row of column names above it and import again.',
    );

  const long = body.filter(({ cells }) => cells.slice(width).some((cell) => !isBlank(cell)));
  if (long.length)
    notices.push(
      `More cells than column names in ${listRows(long.map((r) => r.rowNumber))}. The extra cells were ignored; check for unquoted commas that may have shifted the values.`,
    );

  return {
    headers: columns.map(({ name }) => name),
    rows: body.map(({ cells }): RawRow =>
      Object.fromEntries(columns.map(({ index, name }) => [name, cells[index] ?? ''])),
    ),
    rowNumbers: body.map(({ rowNumber }) => rowNumber),
    notices,
  };
}

/**
 * Hebrew in the old Windows code page is runs of bytes E0 to FA and nothing else above ASCII.
 * Western European text has single accented letters instead, and Cyrillic and Greek use capitals
 * below E0.
 */
function looksHebrew(bytes: Uint8Array): boolean {
  let letters = 0;
  let inRuns = 0;
  let run = 0;
  for (const byte of [...bytes.subarray(0, 100_000), 0]) {
    if (byte >= 0xe0 && byte <= 0xfa) {
      run++;
      continue;
    }
    letters += run;
    if (run > 1) inRuns += run;
    run = 0;
    if (byte >= 0xc0) return false;
  }
  return letters > 3 && inRuns >= letters * 0.8;
}

function decodeText(bytes: Uint8Array, encoding?: string) {
  if (encoding) return { text: new TextDecoder(encoding).decode(bytes), encoding, guessed: false };
  if (bytes[0] === 0xff && bytes[1] === 0xfe)
    return {
      text: new TextDecoder('utf-16le').decode(bytes),
      encoding: 'utf-16le',
      guessed: false,
    };
  if (bytes[0] === 0xfe && bytes[1] === 0xff)
    return {
      text: new TextDecoder('utf-16be').decode(bytes),
      encoding: 'utf-16be',
      guessed: false,
    };
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    return { text, encoding: 'utf-8', guessed: false };
  } catch {
    // Not UTF-8. Older Excel versions save CSV in the regional Windows code page.
    const legacy = looksHebrew(bytes) ? 'windows-1255' : 'windows-1252';
    return { text: new TextDecoder(legacy).decode(bytes), encoding: legacy, guessed: true };
  }
}

function parseDelimited(bytes: Uint8Array, options: ImportOptions): ParsedFile {
  const { text, encoding, guessed } = decodeText(bytes, options.encoding);
  if (text.slice(0, 4096).includes('\0'))
    throw new ImportError('This does not look like a text file. Export it as CSV and try again.');
  // Excel sometimes writes the delimiter as a first line: "sep=;"
  const hint = /^sep=(.)\r?\n/i.exec(text);
  const parsed = Papa.parse<string[]>(hint ? text.slice(hint[0].length) : text, {
    delimiter: hint?.[1] ?? '',
  });
  const unclosed = parsed.errors.find((error) => error.code === 'MissingQuotes');
  if (unclosed)
    throw new ImportError(
      `A quotation mark opened near row ${(unclosed.row ?? 0) + 1} is never closed, so the rows after it cannot be separated. Fix the quote and import again.`,
    );
  const table = buildTable(parsed.data);
  if (hint) table.rowNumbers = table.rowNumbers.map((n) => n + 1);
  const badQuotes = parsed.errors.filter((error) => error.code === 'InvalidQuotes');
  if (badQuotes.length)
    table.notices.push(
      `Misplaced quotation marks in ${listRows([...new Set(badQuotes.map((e) => (e.row ?? 0) + 1))])}. Check that these rows were read correctly.`,
    );
  if (guessed)
    table.notices.push(
      `The file is not in UTF-8. It was read as ${encoding === 'windows-1255' ? 'Hebrew' : 'Western European'}; if letters look wrong, choose another text encoding.`,
    );
  return { ...table, source: { kind: 'csv', encoding } };
}

async function parseWorkbook(file: File, options: ImportOptions): Promise<ParsedFile> {
  const workbook = await readWorkbook(file).catch((error: unknown) => {
    throw new ImportError(
      'The Excel file could not be read. It may be damaged. Try saving it again as .xlsx or as CSV.',
      { cause: error },
    );
  });
  const sheets = workbook.map(({ sheet }) => sheet);
  // Without an explicit choice, use the first sheet that holds a table (skips empty ones).
  let failure: unknown = new ImportError('The workbook has no sheets.');
  for (const { sheet, data } of workbook) {
    if (options.sheet && options.sheet !== sheet) continue;
    try {
      const table = buildTable(data);
      if (sheets.length > 1 && !options.sheet)
        table.notices.unshift(
          `The workbook has ${sheets.length} sheets. "${sheet}" was imported; you can switch below.`,
        );
      return { ...table, source: { kind: 'xlsx', sheet, sheets } };
    } catch (error) {
      failure = error;
    }
  }
  throw failure;
}

export async function parseDataFile(file: File, options: ImportOptions = {}): Promise<ParsedFile> {
  const extension = file.name.split('.').pop()?.toLowerCase() ?? '';
  if (!['csv', 'tsv', 'txt', 'xlsx'].includes(extension))
    throw new ImportError(
      extension === 'xls'
        ? 'The older .xls format is not supported. In Excel, choose Save As and pick .xlsx or CSV.'
        : 'This file type is not supported. Use a .csv, .tsv or .xlsx file.',
    );
  if (!file.size) throw new ImportError('The file is empty.');
  if (file.size > MAX_FILE_BYTES)
    throw new ImportError('The file is larger than 50 MB. Split it or remove unneeded columns.');

  const signature = new Uint8Array(await file.slice(0, 4).arrayBuffer());
  const isZip = signature[0] === 0x50 && signature[1] === 0x4b;
  const isLegacyOffice = signature[0] === 0xd0 && signature[1] === 0xcf;
  if (isLegacyOffice)
    throw new ImportError(
      'This is an older or password-protected Excel file. Save it as an unprotected .xlsx or as CSV.',
    );
  if (isZip) return parseWorkbook(file, options);
  if (extension === 'xlsx')
    throw new ImportError(
      'The file is named .xlsx but is not an Excel workbook. Save it again as .xlsx or as CSV.',
    );
  return parseDelimited(new Uint8Array(await file.arrayBuffer()), options);
}
