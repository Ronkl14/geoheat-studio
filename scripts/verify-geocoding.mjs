// Checks the place search against the real Nominatim service, using the application's own code.
// It is a small, manual smoke test and is deliberately not part of `npm test` or CI:
//
//   npm run verify:geocoding              answers from the recording, no network
//   npm run verify:geocoding -- --live    asks the real service and refreshes the recording
//
// Requests are sent one at a time, 1.6 s apart, as the usage policy requires. Do not run the live
// mode repeatedly or on a schedule: https://operations.osmfoundation.org/policies/nominatim/
import { readFile, writeFile } from 'node:fs/promises';
import {
  assessAnswer,
  createGeocoder,
  createPlaceQuery,
  createSearchUrl,
  distanceKm,
} from '../src/services/geocode.ts';

const folder = new URL('../tests/fixtures/geo/', import.meta.url);
const live = process.argv.includes('--live');
const cases = JSON.parse(await readFile(new URL('cases.json', folder), 'utf8'));
const recording = live
  ? { recorded: new Date().toISOString().slice(0, 10), license: '', answers: {} }
  : JSON.parse(await readFile(new URL('nominatim.json', folder), 'utf8'));

/** Keeps what the application reads, with only the names that can matter for these cases. */
function trim(entry) {
  const { lat, lon, addresstype, display_name, address, namedetails } = entry;
  const names = Object.entries(namedetails ?? {}).filter(([key]) =>
    /^(name|\w*_name)(:(en|he|fr|de|hu|ja|hi|pt|cy|es))?$/.test(key),
  );
  return {
    lat,
    lon,
    addresstype,
    display_name,
    address: { postcode: address?.postcode, country_code: address?.country_code },
    namedetails: Object.fromEntries(names),
  };
}

const geocoder = createGeocoder({
  minInterval: live ? 1600 : 0,
  fetch: async (url) => {
    if (!live) return Response.json(recording.answers[url]);
    const headers = {
      'User-Agent': process.env.GEOCODER_USER_AGENT ?? 'geocoding-accuracy-check/1.0',
      'Accept-Language': 'en',
    };
    const response = await fetch(url, { headers, signal: AbortSignal.timeout(15_000) });
    if (response.ok) recording.answers[url] = (await response.clone().json()).map(trim);
    return response;
  },
});

const rows = [];
for (const item of cases) {
  const query = createPlaceQuery(item);
  const row = { ...item, url: createSearchUrl(query.text, query.country), query };
  try {
    const answer = await geocoder.search(query, new AbortController().signal);
    const [first] = answer.candidates;
    const isNear = (candidate) => distanceKm(candidate, item.at) <= item.km;
    const outcome = assessAnswer(answer);
    const found = item.at ? answer.candidates.find(isNear) : first;
    const correct = outcome === 'match' ? Boolean(first && item.at && isNear(first)) : true;
    const listed = ['none', 'no-town'].includes(outcome) || Boolean(found);
    row.pass = outcome === item.expect && correct && listed;
    Object.assign(row, { outcome, first, found, count: answer.candidates.length });
    row.km = first && item.at ? distanceKm(first, item.at) : null;
  } catch (error) {
    Object.assign(row, { pass: false, outcome: `blocked: ${error.message}` });
  }
  rows.push(row);
}

const cell = (text) => String(text ?? '').replaceAll('|', '/');
console.log(
  '| Input | Region | Country | Expected area | First result | Coordinates | Distance | Results | Outcome | Check |',
);
console.log('| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |');
for (const row of rows)
  console.log(
    `| ${[
      row.place,
      row.region,
      row.country,
      row.area,
      row.first && `${row.first.title}, ${row.first.area} (${row.first.kind}, ${row.first.match})`,
      row.first && `${row.first.lat.toFixed(4)}, ${row.first.lng.toFixed(4)}`,
      row.km == null ? '' : `${row.km.toFixed(1)} km`,
      row.count,
      row.outcome,
      row.pass ? 'pass' : 'FAIL',
    ]
      .map(cell)
      .join(' | ')} |`,
  );
const failed = rows.filter((row) => !row.pass).length;
console.log(
  `\n${rows.length - failed} of ${rows.length} as expected (${live ? 'live service' : `recording of ${recording.recorded}`}).`,
);
if (live) {
  recording.license = 'Data © OpenStreetMap contributors, ODbL 1.0. https://osm.org/copyright';
  await writeFile(new URL('nominatim.json', folder), JSON.stringify(recording, null, 1) + '\n');
}
process.exitCode = failed ? 1 : 0;
