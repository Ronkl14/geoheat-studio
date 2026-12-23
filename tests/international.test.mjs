import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { guessMapping } from '../src/data/columns.ts';
import { countryCode, countryOptions } from '../src/data/countries.ts';
import { normalizeDate } from '../src/data/dates.ts';
import { cellText } from '../src/data/format.ts';
import { mapRows, pendingPlaces, placeKey } from '../src/data/mapping.ts';
import { compareName, isRightToLeft } from '../src/data/names.ts';
import { assessQuality } from '../src/data/stats.ts';
import { parseDataFile } from '../src/services/fileParsing.ts';

const load = async (name) => {
  const bytes = await readFile(new URL(`fixtures/geo/${name}`, import.meta.url));
  const parsed = await parseDataFile(new File([bytes], name));
  const mapping = guessMapping(parsed.headers, parsed.rows);
  const points = mapRows(parsed.rows, mapping, parsed.rowNumbers);
  return { ...parsed, mapping, points, quality: assessQuality(points) };
};

test('Hebrew CSV: headers, countries, punctuation and direction marks', async () => {
  const { mapping, points, quality } = await load('israel-hebrew.csv');
  assert.deepEqual(
    [mapping.mode, mapping.place, mapping.country, mapping.value, mapping.category, mapping.date],
    ['places', 'עיר', 'מדינה', 'כמות', 'קטגוריה', 'תאריך'],
  );
  assert.equal(quality.unresolved, 28);
  assert.equal(quality.reasons['missing-place'], 1);
  assert.equal(pendingPlaces(points).length, 25);
  // Haifa appears as IL, and as ישראל wrapped in invisible direction marks.
  const haifa = pendingPlaces(points).find(({ place }) => place === 'חיפה');
  assert.equal(haifa.count, 2);
  assert.equal(points[0].dateKey, '2023-07-21');
});

test('Hebrew CSV in the old Windows code page is recognized', async () => {
  const { source, notices, points } = await load('israel-hebrew-windows-1255.csv');
  assert.equal(source.encoding, 'windows-1255');
  assert.match(notices[0], /read as Hebrew/);
  assert.equal(points[0].place, 'ירושלים');
});

test('Western European, Cyrillic and Greek files are not mistaken for Hebrew', async () => {
  const encodingOf = async (bytes) => {
    const head = new TextEncoder().encode('a,b\n');
    const file = new File([head, Uint8Array.from(bytes), '\nx,y'], 'x.csv');
    return (await parseDataFile(file)).source.encoding;
  };
  const french = [...Buffer.from('Orl\u00e9ans,Saint-\u00c9tienne,cr\u00e9\u00e9e', 'latin1')];
  assert.equal(await encodingOf(french), 'windows-1252');
  assert.equal(await encodingOf([0xcc, 0xee, 0xf1, 0xea, 0xe2, 0xe0]), 'windows-1252'); // Москва
  assert.equal(await encodingOf([0xc1, 0xe8, 0xde, 0xed, 0xe1]), 'windows-1252'); // Αθήνα
});

test('English CSV with a byte order mark', async () => {
  const { headers, quality } = await load('israel-english.csv');
  assert.equal(headers[0], 'City');
  assert.equal(quality.ready, 72);
});

test('Hebrew workbook mixing coordinates and place names', async () => {
  const { mapping, quality, points } = await load('israel-mixed.xlsx');
  assert.equal(mapping.latitude, 'קו רוחב');
  assert.equal(mapping.region, 'מחוז');
  assert.deepEqual([quality.ready, quality.unresolved, quality.invalid], [19, 5, 1]);
  for (const { lat, lng, status } of points.filter((point) => point.status === 'ready')) {
    assert.ok(lat > 29.4 && lat < 33.4 && lng > 34.2 && lng < 35.9, `${lat}, ${lng} ${status}`);
  }
});

test('the international CSV and workbook give the same result', async () => {
  const [csv, xlsx] = [await load('international.csv'), await load('international.xlsx')];
  assert.deepEqual(csv.quality, xlsx.quality);
  assert.deepEqual([csv.quality.ready, csv.quality.unresolved, csv.quality.invalid], [10, 23, 2]);
  assert.deepEqual(
    csv.points.map(({ lat, lng, place, dateKey }) => [lat, lng, place, dateKey]),
    xlsx.points.map(({ lat, lng, place, dateKey }) => [lat, lng, place, dateKey]),
  );
});

test('countries are recognized by name in many languages and by code', () => {
  const same = (code, ...names) => {
    for (const name of names) assert.equal(countryCode(name), code, name);
  };
  same('il', 'Israel', 'ישראל', 'IL', ' il ', 'Israël', 'イスラエル');
  same('us', 'USA', 'U.S.A.', 'United States', 'ארה"ב', 'États-Unis');
  same('gb', 'UK', 'GB', 'United Kingdom', 'England', 'Royaume-Uni');
  same('de', 'DE', 'Deutschland', 'Németország');
  same('hu', 'Hungary', 'Magyarország');
  same('jp', '日本');
  same('in', 'भारत');
  same('br', 'Brasil');
  same('', 'Texas', '', 'Atlantis', 'ZZ');
  assert.ok(countryOptions().some(({ code, name }) => code === 'il' && name === 'Israel'));
});

test('place keys merge ways of typing, not different places', () => {
  const key = placeKey('תל אביב-יפו', 'ישראל');
  assert.equal(placeKey('תל אביב־יפו', 'IL'), key);
  assert.equal(placeKey('\u200fתל אביב יפו ', 'Israel'), key);
  assert.equal(placeKey('Be’er Sheva', ''), placeKey("Be'er Sheva", ''));
  assert.notEqual(placeKey("Be'er Sheva", ''), placeKey("Be'er Ya'akov", ''));
  assert.notEqual(
    placeKey('Springfield', 'US', 'Illinois'),
    placeKey('Springfield', 'US', 'Missouri'),
  );
  assert.notEqual(placeKey('Paris', 'FR'), placeKey('Paris', 'US'));
});

test('names are compared across accents, quotes and alternative names', () => {
  assert.equal(compareName('Orleans', ['Orléans']), 'exact');
  assert.equal(compareName('צה"ל', ['צה״ל']), 'exact');
  assert.equal(compareName('Tzfat', ['Safed', 'צפת', 'Tzfat']), 'exact');
  assert.equal(compareName('Modiin', ['Modiin-Maccabim-Reut']), 'similar');
  assert.equal(compareName('Muenchen', ['München', 'Munich']), 'similar');
  assert.equal(compareName("Be'er Ya'akov", ["Be'er Sheva", 'באר שבע']), 'different');
  assert.equal(compareName('Paris', ['Perth']), 'different');
});

test('invisible marks are removed, visible punctuation is kept', () => {
  assert.equal(cellText('\ufeff\u200fצה״ל ג׳ורג׳\u200e'), 'צה״ל ג׳ורג׳');
  assert.ok(isRightToLeft('עיר city מדינה'));
  assert.ok(!isRightToLeft('city country 日本'));
});

test('columns are recognized in the languages of the example countries', () => {
  const place = (...headers) => {
    const { place, country, value, date } = guessMapping(headers);
    return [place, country, value, date];
  };
  for (const headers of [
    ['Ville', 'Pays', 'Valeur', 'Année'],
    ['Stadt', 'Land', 'Anzahl', 'Datum'],
    ['Város', 'Ország', 'Érték', 'Dátum'],
    ['都市', '国', '値', '日付'],
    ['शहर', 'देश', 'मान', 'दिनांक'],
    ['Cidade', 'País', 'Quantidade', 'Data'],
    ['יישוב', 'ארץ', 'ערך', 'שנה'],
  ])
    assert.deepEqual(place(...headers), headers);
  assert.equal(guessMapping(['city', 'state', 'country']).region, 'state');
});

test('Hungarian and Japanese dates', () => {
  assert.equal(normalizeDate('2024. 03. 15.'), '2024-03-15');
  assert.equal(normalizeDate('2024年3月5日'), '2024-03-05');
  assert.equal(normalizeDate('2024年3月'), '2024-03');
  assert.equal(normalizeDate('2024-13'), '');
});
