import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { guessMapping } from '../src/data/columns.ts';
import { cellText } from '../src/data/format.ts';
import { mapRows } from '../src/data/mapping.ts';
import { assessQuality } from '../src/data/stats.ts';
import { buildTable, parseDataFile } from '../src/services/fileParsing.ts';

const csv = (content, name = 'data.csv') => new File([content], name);
const parse = (content, options) => parseDataFile(csv(content), options);
const example = async (path) =>
  new File([await readFile(new URL(`../${path}`, import.meta.url))], path.split('/').pop());

test('CSV parsing reads headers and preserves values as strings', async () => {
  const parsed = await parse('latitude,longitude,value\n31.5,34.8,0012');
  assert.deepEqual(parsed.headers, ['latitude', 'longitude', 'value']);
  assert.equal(parsed.rows[0].value, '0012');
  assert.deepEqual(parsed.notices, []);
});

test('repeated and missing column names are repaired with a notice', async () => {
  const repeated = await parse('lat,lat\n1,2');
  assert.deepEqual(repeated.headers, ['lat', 'lat (2)']);
  assert.match(repeated.notices[0], /"lat" is repeated/);
  const unnamed = await parse('lat,\n1,2');
  assert.deepEqual(unnamed.headers, ['lat', 'Column 2']);
  assert.match(unnamed.notices[0], /has no name/);
  const trailing = await parse('lat,lon,,\n1,2,,');
  assert.deepEqual(trailing.headers, ['lat', 'lon']);
  assert.deepEqual(trailing.notices, []);
});

test('single-column, semicolon, tab and "sep=" files', async () => {
  assert.deepEqual((await parse('place\nParis\nRome')).rows, [
    { place: 'Paris' },
    { place: 'Rome' },
  ]);
  assert.equal((await parse('lat;lon\n1,5;2,5')).rows[0].lon, '2,5');
  assert.equal((await parse('lat\tlon\n1\t2')).rows[0].lon, '2');
  const hinted = await parse('sep=;\r\nlat;lon\r\n1;2');
  assert.deepEqual(hinted.headers, ['lat', 'lon']);
  assert.deepEqual(hinted.rowNumbers, [3]);
});

test('row numbers match the file when there are blank lines', async () => {
  const { rows, rowNumbers } = await parse('\nlat,lon\n1,2\n,\n\n3,4');
  assert.equal(rows.length, 2);
  assert.deepEqual(rowNumbers, [3, 6]);
});

test('uneven rows and unclosed quotes', async () => {
  const uneven = await parse('city,lat\nParis,48\nWashington, DC,38\nRome');
  assert.equal(uneven.rows[2].lat, '');
  assert.match(uneven.notices[0], /row 3/);
  await assert.rejects(parse('city,lat\n"Paris,48\nRome,41'), /quotation mark/);
});

test('text encodings', async () => {
  const latin1 = new Uint8Array([...'city\nM'].map((c) => c.charCodeAt(0)).concat(0xfc, 0x6e));
  const guessed = await parse(latin1);
  assert.equal(guessed.rows[0].city, 'Mün');
  assert.equal(guessed.source.encoding, 'windows-1252');
  assert.match(guessed.notices[0], /not in UTF-8/);
  const hebrew = new Uint8Array([0x61, 0x0a, 0xe7, 0xe9, 0xf4, 0xe4]);
  assert.equal((await parse(hebrew, { encoding: 'windows-1255' })).rows[0].a, 'חיפה');
  const utf16 = new Uint8Array([0xff, 0xfe, 0x61, 0, 0x0a, 0, 0x42, 0x01]);
  assert.equal((await parse(utf16)).rows[0].a, 'ł');
  const bom = await parse('\ufefflat,lon\n1,2');
  assert.deepEqual(bom.headers, ['lat', 'lon']);
});

test('unusable files explain what to do', async () => {
  await assert.rejects(parse(''), /empty/);
  await assert.rejects(parse('\n\n'), /empty/);
  await assert.rejects(parse('lat,lon'), /Only one row/);
  await assert.rejects(parseDataFile(csv('x', 'old.xls')), /Save As/);
  await assert.rejects(parseDataFile(csv('x', 'photo.png')), /not supported/);
  await assert.rejects(parseDataFile(csv('lat,lon\n1,2', 'fake.xlsx')), /not an Excel workbook/);
  await assert.rejects(parseDataFile(csv('PK\x03\x04broken', 'bad.xlsx')), /could not be read/);
  await assert.rejects(
    parseDataFile(csv(new Uint8Array([0xd0, 0xcf, 0x11, 0xe0]), 'locked.xlsx')),
    /password-protected/,
  );
});

test('column names that collide with object internals stay ordinary data', () => {
  const { headers, rows } = buildTable([
    ['__proto__', 'constructor'],
    ['a', 'b'],
  ]);
  assert.deepEqual(headers, ['__proto__', 'constructor']);
  assert.equal(Object.getOwnPropertyDescriptor(rows[0], '__proto__').value, 'a');
});

test('Excel import: sheets, numbers and dates', async () => {
  const parsed = await parseDataFile(await example('public/examples/geoheat-example.xlsx'));
  assert.deepEqual(parsed.source, { kind: 'xlsx', sheet: 'Survey', sheets: ['About', 'Survey'] });
  assert.match(parsed.notices[0], /2 sheets/);
  assert.equal(parsed.rows.length, 341);
  assert.equal(typeof parsed.rows[0].latitude, 'number');
  assert.ok(parsed.rows[0].observed_on instanceof Date);
  const points = mapRows(parsed.rows, guessMapping(parsed.headers, parsed.rows));
  assert.equal(points[0].dateKey, '2022-03-05');
});

test('Excel import: blank rows, empty strings, error cells and times', async () => {
  const { rows, rowNumbers } = await parseDataFile(await example('tests/fixtures/irregular.xlsx'));
  assert.deepEqual(rowNumbers, [3, 5]);
  assert.equal(rows[0].count, '');
  assert.equal(cellText(rows[0].when), '2024-01-01 13:30');
  assert.equal(rows[1].count, '', 'error cells count as empty and are reported as such');
  assert.equal(rows[1].note, 'Ünï');
});

test('the demo dataset maps as documented, in both formats', async () => {
  for (const path of ['src/demo.csv', 'public/examples/geoheat-example.xlsx']) {
    const { headers, rows } = await parseDataFile(await example(path));
    const mapping = guessMapping(headers, rows);
    assert.equal(mapping.mode, 'coordinates');
    assert.equal(mapping.category, 'bird_group');
    const quality = assessQuality(mapRows(rows, mapping));
    assert.deepEqual(
      [quality.total, quality.ready, quality.unresolved, quality.invalid],
      [341, 337, 3, 1],
      path,
    );
    assert.deepEqual(quality.warnings, { 'unreadable-value': 1 });
  }
});

test('the place name example keeps non-Latin text', async () => {
  const { headers, rows } = await parseDataFile(await example('public/examples/place-names.csv'));
  assert.equal(guessMapping(headers, rows).mode, 'places');
  assert.equal(rows[6].city, 'חיפה');
});
