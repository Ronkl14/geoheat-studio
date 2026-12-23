import test from 'node:test';
import assert from 'node:assert/strict';
import Papa from 'papaparse';
import { guessMapping } from '../src/data/columns.ts';
import { applyPlaceMatches, mapRows, placeKey } from '../src/data/mapping.ts';
import { binHeat, clusterLocations, groupLocations } from '../src/map/geometry.ts';
import { assignCategoryColors, CATEGORY_COLORS, OTHER_COLOR } from '../src/map/palettes.ts';
import { createMappedCsv, createProblemsCsv } from '../src/services/csvExport.ts';
import { createGeocoder, readCandidates } from '../src/services/geocode.ts';

const readCsv = (text) => Papa.parse(text, { header: true }).data;

test('CSV export quotes commas and escapes embedded quotes', () => {
  const rows = [{ city: 'Tel Aviv, "Center"', lat: 31.5, lon: 34.8 }];
  const csv = createMappedCsv(mapRows(rows, guessMapping(['city', 'lat', 'lon'])));
  assert.match(csv, /"Tel Aviv, ""Center"""/);
  assert.match(csv, /"31\.5","34\.8"/);
});

test('mapped export keeps unmapped source columns and matched locations, and only mapped rows', () => {
  const headers = ['city', 'notes', 'status'];
  const rows = [
    { city: 'Haifa', notes: 'ok', status: 'done' },
    { city: 'Nowhere', notes: '', status: '' },
  ];
  const mapping = guessMapping(headers);
  const matches = { [placeKey('Haifa', '')]: { lat: 32.8, lng: 35, name: 'Haifa, Israel' } };
  const points = applyPlaceMatches(mapRows(rows, mapping), matches);
  const [record, ...rest] = readCsv(createMappedCsv(points, rows, headers, mapping));
  assert.equal(rest.length, 0);
  assert.equal(record.latitude, '32.8');
  assert.equal(record.matched_location, 'Haifa, Israel');
  assert.equal(record.notes, 'ok');
  assert.equal(record.status, 'ready');
  assert.equal(record['status (original)'], 'done');

  const [problem] = readCsv(createProblemsCsv(points, rows, headers));
  assert.equal(problem.source_row, '3');
  assert.equal(problem.city, 'Nowhere');
  assert.match(problem.problem, /place name/);
});

test('exports neutralize spreadsheet formulas but keep negative numbers', () => {
  const rows = [{ city: '=HYPERLINK("http://x")', lat: -1.5, lon: 2, value: -3 }];
  const csv = createMappedCsv(mapRows(rows, guessMapping(['city', 'lat', 'lon', 'value'])));
  const [record] = readCsv(csv);
  assert.equal(record.place, '\'=HYPERLINK("http://x")');
  assert.equal(record.latitude, '-1.5');
  assert.equal(record.value, '-3');
});

test('an exported file can be imported again with the same result', () => {
  const rows = [{ city: 'Oslo', lat: '59,9', lon: '10,7', count: '2,5', date: '3 May 2024' }];
  const headers = Object.keys(rows[0]);
  const mapping = guessMapping(headers, rows);
  const first = mapRows(rows, mapping);
  const again = readCsv(createMappedCsv(first, rows, headers, mapping));
  const second = mapRows(again, guessMapping(Object.keys(again[0]), again));
  for (const field of ['lat', 'lng', 'value', 'dateKey', 'place'])
    assert.equal(second[0][field], first[0][field], field);
});

const reply = (body, status = 200) => new Response(JSON.stringify(body), { status });
const haifa = { display_name: 'Haifa, Israel', lat: '32.8', lon: '35.0', addresstype: 'city' };
const live = () => new AbortController().signal;

test('geocoder caches answers and spaces out requests', async () => {
  const times = [];
  const urls = [];
  const geocoder = createGeocoder({
    minInterval: 60,
    fetch: async (url) => {
      times.push(Date.now());
      urls.push(url);
      return reply([haifa]);
    },
  });
  const [first] = await geocoder.search('Haifa', live());
  assert.deepEqual(first, { name: 'Haifa, Israel', kind: 'city', lat: 32.8, lng: 35 });
  await geocoder.search('  haifa ', live());
  assert.equal(times.length, 1, 'the second search is answered from the cache');
  await geocoder.search('São Paulo, Brasil', live());
  assert.ok(times[1] - times[0] >= 55, `requests were ${times[1] - times[0]} ms apart`);
  assert.equal(new URL(urls[1]).searchParams.get('q'), 'São Paulo, Brasil');
});

test('requests stay spaced even when the first one is sent late', async () => {
  const times = [];
  const geocoder = createGeocoder({
    minInterval: 60,
    fetch: async () => (times.push(performance.now()), reply([])),
  });
  const both = [geocoder.search('a', live()), geocoder.search('b', live())];
  const busyUntil = performance.now() + 40; // Blocks timers, as a slow page would.
  while (performance.now() < busyUntil);
  await Promise.all(both);
  assert.ok(times[1] - times[0] >= 55, `requests were ${times[1] - times[0]} ms apart`);
});

test('geocoder reports limits, outages and empty answers', async () => {
  const search = (fetch) => createGeocoder({ fetch }).search('x', live());
  await assert.rejects(
    search(async () => reply({}, 429)),
    /limiting requests/,
  );
  await assert.rejects(
    search(async () => reply({}, 500)),
    /HTTP 500/,
  );
  await assert.rejects(
    search(async () => {
      throw new TypeError('Failed to fetch');
    }),
    /could not be reached/,
  );
  await assert.rejects(
    search(async () => new Response('<html>')),
    /unexpected answer/,
  );
  assert.deepEqual(await search(async () => reply([])), []);
});

test('a cancelled search never sends a request', async () => {
  let calls = 0;
  const geocoder = createGeocoder({ fetch: async () => (calls++, reply([])) });
  await geocoder.search('a', live());
  const controller = new AbortController();
  const waiting = geocoder.search('b', controller.signal);
  controller.abort();
  await assert.rejects(waiting, { name: 'AbortError' });
  assert.equal(calls, 1);
});

test('malformed geocoding results are dropped', () => {
  const bad = [null, {}, { display_name: 'x', lat: '', lon: '1' }, { ...haifa, lat: '95' }];
  assert.equal(readCandidates([...bad, haifa]).length, 1);
});

const points = [
  [0, 0],
  [0, 0],
  [0, 5],
  [0, 100],
].map(([lat, lng], id) => ({ id, lat, lng, status: 'ready' }));
const flat = (lat, lng) => ({ x: lng, y: lat });

test('markers: identical coordinates are grouped, neighbors are clustered', () => {
  const locations = groupLocations([...points, { lat: 1, lng: 1, status: 'invalid' }]);
  assert.deepEqual(
    locations.map((location) => location.points.length),
    [2, 1, 1],
  );
  assert.deepEqual(
    clusterLocations(locations, flat, 40).map(({ count }) => count),
    [3, 1],
  );
  assert.equal(clusterLocations(locations, flat, 0).length, 3, 'radius 0 keeps them separate');
});

test('heat bins add up weights and ignore zero and negative ones', () => {
  const { bins, peak } = binHeat(
    [
      { x: 1, y: 1, weight: 2 },
      { x: 3, y: 1, weight: 2 },
      { x: 50, y: 1, weight: 1 },
      { x: 90, y: 1, weight: 0 },
      { x: 90, y: 1, weight: -5 },
    ],
    10,
  );
  assert.equal(peak, 4);
  assert.equal(bins.length, 2);
  assert.equal(bins[0].x, 2);
  const small = binHeat([{ x: 0, y: 0, weight: 0.001 }], 10);
  assert.equal(small.peak, 0.001, 'tiny values still define their own scale');
});

test('categories beyond the palette share a neutral color', () => {
  const labels = ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((label) => ({ label, count: 1 }));
  const colors = assignCategoryColors(labels);
  assert.equal(colors.get('a'), CATEGORY_COLORS[0]);
  assert.equal(colors.get('g'), OTHER_COLOR);
});
