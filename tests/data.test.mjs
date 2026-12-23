import test from 'node:test';
import assert from 'node:assert/strict';
import { guessMapping, profileColumns } from '../src/data/columns.ts';
import { parseCoordinate } from '../src/data/coordinates.ts';
import { asYear, detectDateOrder, normalizeDate } from '../src/data/dates.ts';
import { filterPoints, NO_FILTERS } from '../src/data/filters.ts';
import {
  applyPlaceMatches,
  mapRows,
  NO_CATEGORY,
  pendingPlaces,
  placeKey,
  resolveFormats,
} from '../src/data/mapping.ts';
import { detectNumberFormat, parseNumber } from '../src/data/numbers.ts';
import { assessQuality, countCategories, countPeriods, valueStats } from '../src/data/stats.ts';

const statuses = (points) => points.map((point) => point.status);
const reasons = (points) => points.map((point) => point.reason);

test('recognizes geographic aliases', () => {
  const mapping = guessMapping(['City', 'Latitude', 'lng', 'count', 'year']);
  assert.equal(mapping.mode, 'coordinates');
  assert.equal(mapping.place, 'City');
  assert.equal(mapping.longitude, 'lng');
});

test('recognizes decorated, camel-case and non-English column names', () => {
  const gbif = guessMapping(['decimalLatitude', 'decimalLongitude', 'individualCount']);
  assert.deepEqual(
    [gbif.latitude, gbif.longitude, gbif.value],
    ['decimalLatitude', 'decimalLongitude', 'individualCount'],
  );
  const decorated = guessMapping(['Latitude (WGS84)', 'site_longitude', 'Collection_Date']);
  assert.equal(decorated.latitude, 'Latitude (WGS84)');
  assert.equal(decorated.longitude, 'site_longitude');
  assert.equal(decorated.date, 'Collection_Date');
  assert.equal(guessMapping(['קו רוחב', 'קו אורך']).mode, 'coordinates');
});

test('suggestions are checked against the content', () => {
  const projected = guessMapping(['x', 'y'], [{ x: 178500, y: 663900 }]);
  assert.equal(projected.mode, 'places', 'metres are not suggested as degrees');
  assert.equal(guessMapping(['type', 'value'], [{ type: 'a', value: 'high' }]).value, '');
});

test('profiles column types and fill', () => {
  const rows = [
    { a: '1.5', b: '2024-01-02', c: 'x', d: '', e: '1999' },
    { a: 'n/a', b: '2024-02-02', c: 'y', d: '', e: '2001' },
    ...Array.from({ length: 8 }, () => ({ a: 2, b: new Date(0), c: 'z', d: '', e: 2005 })),
  ];
  const profiles = profileColumns(['a', 'b', 'c', 'd', 'e'], rows);
  assert.deepEqual(
    profiles.map(({ type }) => type),
    ['number', 'date', 'text', 'empty', 'date'],
  );
  assert.equal(profiles[3].filled, 0);
});

test('rejects invalid geographical coordinates', () => {
  const rows = [
    { lat: 32, lon: 35 },
    { lat: 100, lon: 1 },
    { lat: '', lon: 2 },
    { lat: 'abc', lon: 2 },
  ];
  const points = mapRows(rows, guessMapping(['lat', 'lon']));
  assert.deepEqual(reasons(points), [
    undefined,
    'out-of-range',
    'missing-coordinates',
    'unreadable-coordinates',
  ]);
  const quality = assessQuality(points);
  assert.equal(quality.ready, 1);
  assert.equal(quality.invalid, 3);
});

test('coordinate notations', () => {
  const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-6, `${actual}`);
  assert.equal(parseCoordinate('51,507', 'latitude'), 51.507, 'comma is always a decimal mark');
  assert.equal(parseCoordinate('\u22123.5', 'longitude'), -3.5);
  assert.equal(parseCoordinate('0.13 W', 'longitude'), -0.13);
  near(parseCoordinate('51°30\'26"N', 'latitude'), 51.507222);
  near(parseCoordinate('S 33° 51′ 30″', 'latitude'), -33.858333);
  near(parseCoordinate("9° 8.5' W", 'longitude'), -9.141667);
  for (const [text, axis] of [
    ['51.5 N', 'longitude'],
    ['-5 S', 'latitude'],
    ["51°75'N", 'latitude'],
    ['51.5, -0.1', 'latitude'],
    ['', 'latitude'],
    [true, 'latitude'],
  ])
    assert.equal(parseCoordinate(text, axis), null, String(text));
});

test('detects swapped and projected coordinates', () => {
  const mapping = guessMapping(['lat', 'lon']);
  const swapped = mapRows(
    [
      { lat: 151.2, lon: -33.8 },
      { lat: 153, lon: -27.4 },
    ],
    mapping,
  );
  assert.equal(assessQuality(swapped).swapSuspected, true);
  const metres = mapRows([{ lat: 663900, lon: 178500 }], mapping);
  assert.equal(assessQuality(metres).projectedSuspected, true);
  assert.equal(assessQuality(metres).swapSuspected, false);
});

test('place mode does not invent coordinates', () => {
  const points = mapRows(
    [
      { city: 'Paris', country: 'France' },
      { city: '', country: 'France' },
    ],
    guessMapping(['city', 'country']),
  );
  assert.deepEqual(statuses(points), ['unresolved', 'invalid']);
  assert.equal(points[0].lat, null);
});

test('rows without coordinates can be placed by name, rows with wrong ones cannot', () => {
  const points = mapRows(
    [
      { city: 'Paris', lat: '', lon: '' },
      { city: 'Paris', lat: '512', lon: '2' },
    ],
    guessMapping(['city', 'lat', 'lon']),
  );
  assert.deepEqual(statuses(points), ['unresolved', 'invalid']);
});

test('confirmed matches apply to identical places only and can be undone', () => {
  const rows = [
    { city: 'Cambridge', country: 'UK' },
    { city: ' cambridge ', country: 'uk' },
    { city: 'Cambridge', country: 'USA' },
    { city: 'constructor', country: '' },
  ];
  const points = mapRows(rows, guessMapping(['city', 'country']));
  assert.deepEqual(
    pendingPlaces(points).map(({ count }) => count),
    [2, 1, 1],
  );
  const matches = {
    [placeKey('Cambridge', 'UK')]: { lat: 52.2, lng: 0.12, name: 'Cambridge, UK' },
  };
  const matched = applyPlaceMatches(points, matches);
  assert.deepEqual(statuses(matched), ['ready', 'ready', 'unresolved', 'unresolved']);
  assert.equal(matched[0].matchedName, 'Cambridge, UK');
  assert.equal(points[0].status, 'unresolved', 'the source points are not modified');
});

test('place keys treat composed and decomposed Unicode as the same name', () => {
  assert.equal(placeKey('Kraków', 'Polska'), placeKey('Krako\u0301w', 'Polska'));
  assert.notEqual(placeKey('a|b', ''), placeKey('a', 'b'));
});

test('numbers: separators, notations and rejects', () => {
  assert.equal(parseNumber('12,5'), 12.5);
  assert.equal(parseNumber('1,234,567'), 1234567);
  assert.equal(parseNumber('1.234.567,8'), 1234567.8);
  assert.equal(parseNumber('1,234.5'), 1234.5);
  assert.equal(parseNumber('1 234,5'), 1234.5);
  assert.equal(parseNumber('1e-5'), 0.00001);
  assert.equal(parseNumber('45 %'), 45);
  assert.equal(parseNumber('٣٤'), 34);
  assert.equal(parseNumber('1,234', 'dot'), 1234);
  assert.equal(parseNumber('1,234', 'comma'), 1.234);
  assert.equal(parseNumber('1.234', 'comma'), 1234);
  assert.equal(parseNumber('0,123'), 0.123);
  for (const text of ['not numeric', '', '12 5', '1-2', '1,23,4', NaN, true, new Date()])
    assert.equal(parseNumber(text), null, String(text));
});

test('the number format is inferred from the whole column', () => {
  assert.deepEqual(detectNumberFormat(['1,234', '2,5']), { format: 'comma', ambiguous: false });
  assert.deepEqual(detectNumberFormat(['1,234', '2.5']), { format: 'dot', ambiguous: false });
  assert.deepEqual(detectNumberFormat(['1,234', '7']), { format: 'dot', ambiguous: true });
  const rows = [
    { lat: 1, lon: 1, count: '1.234' },
    { lat: 1, lon: 2, count: '2,5' },
  ];
  const points = mapRows(rows, guessMapping(['lat', 'lon', 'count']));
  assert.deepEqual(
    points.map(({ value }) => value),
    [1234, 2.5],
  );
});

test('missing and unreadable values are reported and never become zero', () => {
  const rows = ['', 'n/a', '-4', '0'].map((count, lon) => ({ lat: 1, lon, count }));
  const points = mapRows(rows, guessMapping(['lat', 'lon', 'count']));
  assert.deepEqual(
    points.map(({ value }) => value),
    [null, null, -4, 0],
  );
  assert.deepEqual(
    points.map(({ warnings }) => warnings),
    [['missing-value'], ['unreadable-value'], ['negative-value'], []],
  );
  assert.equal(valueStats(points).mean, -2);
});

test('dates: formats, impossible days and unknown text', () => {
  assert.equal(asYear('2024-06-03'), '2024');
  assert.equal(normalizeDate('2024/6/3'), '2024-06-03');
  assert.equal(normalizeDate('2024-06-03T23:30:00Z'), '2024-06-03');
  assert.equal(normalizeDate('20240603'), '2024-06-03');
  assert.equal(normalizeDate('3 June 2024'), '2024-06-03');
  assert.equal(normalizeDate('June 3, 2024'), '2024-06-03');
  assert.equal(normalizeDate('Jun 2024'), '2024-06');
  assert.equal(normalizeDate(1887), '1887');
  assert.equal(normalizeDate('2023-02-29'), '');
  assert.equal(normalizeDate('31/04/2024', 'dmy'), '');
  assert.equal(normalizeDate('soon'), '');
});

test('ambiguous day and month order is not guessed', () => {
  assert.deepEqual(detectDateOrder(['03/04/2024']), { order: null, ambiguous: true });
  assert.deepEqual(detectDateOrder(['03/04/2024', '25/04/2024']).order, 'dmy');
  assert.deepEqual(detectDateOrder(['03/04/2024', '04/25/2024']).order, 'mdy');
  assert.equal(normalizeDate('03/04/2024'), '2024');
  assert.equal(normalizeDate('03/04/2024', 'dmy'), '2024-04-03');
  assert.equal(normalizeDate('03/04/2024', 'mdy'), '2024-03-04');
  const mapping = guessMapping(['lat', 'lon', 'date']);
  assert.equal(resolveFormats([{ date: '03/04/2024' }], mapping).dateAmbiguous, true);
});

test('Excel dates keep their day in every time zone', () => {
  const before = process.env.TZ;
  for (const zone of ['America/Los_Angeles', 'Asia/Tokyo']) {
    process.env.TZ = zone;
    assert.equal(normalizeDate(new Date(Date.UTC(2024, 0, 1))), '2024-01-01', zone);
  }
  if (before === undefined) delete process.env.TZ;
  else process.env.TZ = before;
});

test('duplicates are reported, and left out only on request', () => {
  const rows = [
    { lat: 1, lon: 1 },
    { lat: 1, lon: 1 },
    { lat: 1, lon: 2 },
  ];
  const mapping = guessMapping(['lat', 'lon']);
  assert.deepEqual(statuses(mapRows(rows, mapping)), ['ready', 'ready', 'ready']);
  assert.equal(assessQuality(mapRows(rows, mapping)).warnings.duplicate, 1);
  const without = mapRows(rows, { ...mapping, excludeDuplicates: true });
  assert.deepEqual(statuses(without), ['ready', 'excluded', 'ready']);
});

const records = [
  { lat: 1, lon: 1, category: 'A', date: '2023-05-01' },
  { lat: 2, lon: 2, category: 'B', date: '2024-02-10' },
  { lat: 3, lon: 3, category: 'A', date: '2024' },
  { lat: 4, lon: 4, category: '', date: '' },
];
const recordPoints = mapRows(records, guessMapping(['lat', 'lon', 'category', 'date']));
const ids = (filters) =>
  filterPoints(recordPoints, { ...NO_FILTERS, ...filters }).map(({ id }) => id);

test('filters combine categories and dates', () => {
  assert.deepEqual(ids({}), [1, 2, 3, 4]);
  assert.deepEqual(ids({ categories: ['A'], from: '2024', to: '2024' }), [3]);
  assert.deepEqual(ids({ categories: [] }), []);
  assert.deepEqual(ids({ categories: [NO_CATEGORY] }), [4]);
  assert.deepEqual(ids({ from: '2023-05-01', to: '2023-12-31' }), [1]);
  assert.deepEqual(ids({ to: '2023' }), [1], 'undated rows are left out by date filters');
  assert.deepEqual(ids({ from: '2024-02-01' }), [2], 'a bare year is not assumed to match');
});

test('statistics', () => {
  assert.equal(valueStats([]), null);
  assert.equal(valueStats([{ value: 1 }, { value: 9 }, { value: 2 }]).median, 2);
  assert.deepEqual(countCategories(recordPoints)[0], { label: 'A', count: 2 });
  assert.deepEqual(countPeriods(recordPoints), [
    { label: '2023', count: 1 },
    { label: '2024', count: 2 },
  ]);
  assert.equal(countPeriods([recordPoints[1]]).length, 12, 'a single year is shown by month');
});

test('handles 200,000 rows', () => {
  const rows = Array.from({ length: 200_000 }, (_, i) => ({ lat: i % 80, lon: i % 170, count: i }));
  const points = mapRows(rows, guessMapping(['lat', 'lon', 'count']));
  assert.equal(valueStats(points).max, 199_999);
});
