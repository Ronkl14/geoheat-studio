import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import Papa from 'papaparse';
import { guessMapping } from '../src/data/columns.ts';
import { applyPlaceMatches, mapRows, placeKey } from '../src/data/mapping.ts';
import { binHeat, clusterLocations, groupLocations } from '../src/map/geometry.ts';
import { assignCategoryColors, CATEGORY_COLORS, OTHER_COLOR } from '../src/map/palettes.ts';
import { createMappedCsv, createProblemsCsv } from '../src/services/csvExport.ts';
import {
  assessAnswer,
  createGeocoder,
  createPlaceQuery,
  createSearchUrl,
  distanceKm,
  readAnswer,
  simplerSpelling,
} from '../src/services/geocode.ts';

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
const ask = (text, country = '') => ({ text, place: text, country });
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
  const { candidates, more } = await geocoder.search(ask('Haifa'), live());
  assert.deepEqual(candidates, [
    {
      name: 'Haifa, Israel',
      title: 'Haifa',
      area: 'Israel',
      kind: 'city',
      lat: 32.8,
      lng: 35,
      settlement: true,
      match: 'exact',
      country: '',
    },
  ]);
  assert.equal(more, false);
  await geocoder.search(ask('  haifa '), live());
  assert.equal(times.length, 1, 'the second search is answered from the cache');
  await geocoder.search(ask('São Paulo, Brasil'), live());
  assert.ok(times[1] - times[0] >= 55, `requests were ${times[1] - times[0]} ms apart`);
  assert.equal(new URL(urls[1]).searchParams.get('q'), 'São Paulo, Brasil');
});

test('requests stay spaced even when the first one is sent late', async () => {
  const times = [];
  const geocoder = createGeocoder({
    minInterval: 60,
    fetch: async () => (times.push(performance.now()), reply([])),
  });
  const both = [geocoder.search(ask('a'), live()), geocoder.search(ask('b'), live())];
  const busyUntil = performance.now() + 40; // Blocks timers, as a slow page would.
  while (performance.now() < busyUntil);
  await Promise.all(both);
  assert.ok(times[1] - times[0] >= 55, `requests were ${times[1] - times[0]} ms apart`);
});

test('geocoder reports limits, outages and empty answers', async () => {
  const search = (fetch) => createGeocoder({ fetch }).search(ask('x'), live());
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
  assert.deepEqual((await search(async () => reply([]))).candidates, []);
});

test('a cancelled search never sends a request', async () => {
  let calls = 0;
  const geocoder = createGeocoder({ fetch: async () => (calls++, reply([])) });
  await geocoder.search(ask('a'), live());
  const controller = new AbortController();
  const waiting = geocoder.search(ask('b'), controller.signal);
  controller.abort();
  await assert.rejects(waiting, { name: 'AbortError' });
  assert.equal(calls, 1);
});

test('after a rate limit nothing is sent until the pause is over', async () => {
  let calls = 0;
  const geocoder = createGeocoder({ minInterval: 0, fetch: async () => (calls++, reply({}, 429)) });
  await assert.rejects(geocoder.search(ask('a'), live()), /Try again in 60 seconds/);
  await assert.rejects(geocoder.search(ask('b'), live()), /limiting requests/);
  assert.equal(calls, 1);
});

test('a slow service is reported as such, and the search can be repeated', async () => {
  let slow = true;
  const geocoder = createGeocoder({
    minInterval: 0,
    timeout: 20,
    fetch: (url, { signal }) =>
      slow
        ? new Promise((_, reject) => {
            const hold = setTimeout(() => {}, 1000);
            signal.addEventListener('abort', () => (clearTimeout(hold), reject(signal.reason)));
          })
        : Promise.resolve(reply([haifa])),
  });
  await assert.rejects(geocoder.search(ask('Haifa'), live()), /took too long/);
  slow = false;
  assert.equal((await geocoder.search(ask('Haifa'), live())).candidates.length, 1);
});

test('a recognized country limits the search instead of joining the text', () => {
  const at = (place, region, country) => createPlaceQuery({ place, region, country });
  assert.deepEqual(at('Haifa', '', 'IL'), { text: 'Haifa', place: 'Haifa', country: 'il' });
  assert.equal(at('חיפה', '', 'ישראל').country, 'il');
  assert.equal(at('Paris', 'Texas', 'USA').text, 'Paris, Texas');
  assert.deepEqual(at('Leiden', '', 'Atlantis'), {
    text: 'Leiden, Atlantis',
    place: 'Leiden',
    country: '',
  });
  const place = { place: 'Haifa', region: '' };
  assert.equal(createPlaceQuery({ ...place, country: '' }, 'il').country, 'il');
  assert.equal(createPlaceQuery({ ...place, country: 'Atlantis' }, 'il').country, '');
  assert.match(createSearchUrl('Haifa', 'il'), /countrycodes=il/);
});

test('entering one town twice is not ambiguity, but two towns are', () => {
  const town = (lat, lon, extra) => ({
    display_name: 'Newtown, X',
    lat: String(lat),
    lon: String(lon),
    addresstype: 'town',
    address: { country_code: 'x' },
    ...extra,
  });
  const read = (...entries) => readAnswer(entries, 'Newtown');
  const twice = read(town(10, 10, { addresstype: 'suburb' }), town(10.01, 10.01));
  assert.equal(twice.candidates.length, 1);
  assert.equal(twice.candidates[0].kind, 'town', 'the town itself is preferred');
  assert.equal(assessAnswer(twice), 'match');
  assert.equal(assessAnswer(read(town(10, 10), town(12, 10))), 'ambiguous');
  const abroad = read(town(10, 10), town(10.01, 10.01, { address: { country_code: 'y' } }));
  assert.equal(abroad.candidates.length, 2, 'towns facing each other across a border both stay');
  const street = town(10, 10, { addresstype: 'road' });
  assert.equal(assessAnswer(read(street)), 'no-town');
  assert.equal(assessAnswer(read()), 'none');
  assert.equal(read(street, town(12, 10)).candidates[0].kind, 'town', 'towns come first');
});

test('another spelling is suggested only for apostrophes inside words', () => {
  assert.equal(simplerSpelling("Modi'in"), 'Modiin');
  assert.equal(simplerSpelling('Be’er Ya’akov'), 'Beer Yaakov');
  assert.equal(simplerSpelling('Haifa'), '');
});

const recorded = (name) =>
  JSON.parse(readFileSync(new URL(`fixtures/geo/${name}.json`, import.meta.url), 'utf8'));

test('recorded real answers lead to the expected town for every reference case', async () => {
  const { answers } = recorded('nominatim');
  const geocoder = createGeocoder({
    minInterval: 0,
    fetch: async (url) => reply(answers[url] ?? assert.fail(`no recording of ${url}`)),
  });
  for (const item of recorded('cases')) {
    const label = [item.place, item.region, item.country].join(' | ');
    const answer = await geocoder.search(createPlaceQuery(item), live());
    const verdict = assessAnswer(answer);
    assert.equal(verdict, item.expect, label);
    if (!item.at || verdict === 'no-town') continue;
    const near = answer.candidates.filter((candidate) => distanceKm(candidate, item.at) <= item.km);
    assert.ok(near.length, `${label}: the expected town is listed`);
    if (verdict === 'match') assert.equal(near[0], answer.candidates[0], `${label}: listed first`);
  }
});

test('malformed geocoding results are dropped', () => {
  const bad = [null, {}, { display_name: 'x', lat: '', lon: '1' }, { ...haifa, lat: '95' }];
  assert.equal(readAnswer([...bad, haifa], 'Haifa').candidates.length, 1);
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
