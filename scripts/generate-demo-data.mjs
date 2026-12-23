// Generates the synthetic example files. Everything in them is invented; only the approximate
// city locations are real. Run with: node scripts/generate-demo-data.mjs
import { mkdirSync, writeFileSync } from 'node:fs';

let state = 20240517;
/** Small seeded generator (mulberry32) so that the output is reproducible. */
function random() {
  state = (state + 0x6d2b79f5) | 0;
  let t = Math.imul(state ^ (state >>> 15), 1 | state);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const between = (low, high) => low + random() * (high - low);

// name, country, latitude, longitude, relative survey effort, coastal
const SITES = [
  ['Lisbon', 'Portugal', 38.72, -9.14, 12, true],
  ['Porto', 'Portugal', 41.15, -8.61, 7, true],
  ['Seville', 'Spain', 37.39, -5.98, 14, false],
  ['Valencia', 'Spain', 39.47, -0.38, 10, true],
  ['Barcelona', 'Spain', 41.39, 2.17, 11, true],
  ['Madrid', 'Spain', 40.42, -3.7, 6, false],
  ['Marseille', 'France', 43.3, 5.37, 12, true],
  ['Paris', 'France', 48.86, 2.35, 8, false],
  ['Nantes', 'France', 47.22, -1.55, 9, true],
  ['London', 'United Kingdom', 51.51, -0.13, 13, false],
  ['Edinburgh', 'United Kingdom', 55.95, -3.19, 9, true],
  ['Dublin', 'Ireland', 53.35, -6.26, 9, true],
  ['Amsterdam', 'Netherlands', 52.37, 4.9, 17, true],
  ['Brussels', 'Belgium', 50.85, 4.35, 7, false],
  ['Hamburg', 'Germany', 53.55, 9.99, 12, true],
  ['Berlin', 'Germany', 52.52, 13.4, 9, false],
  ['Munich', 'Germany', 48.14, 11.58, 7, false],
  ['Copenhagen', 'Denmark', 55.68, 12.57, 14, true],
  ['Oslo', 'Norway', 59.91, 10.75, 8, true],
  ['Stockholm', 'Sweden', 59.33, 18.07, 9, true],
  ['Helsinki', 'Finland', 60.17, 24.94, 8, true],
  ['Gdańsk', 'Poland', 54.35, 18.65, 9, true],
  ['Kraków', 'Poland', 50.06, 19.94, 6, false],
  ['Prague', 'Czechia', 50.08, 14.44, 6, false],
  ['Vienna', 'Austria', 48.21, 16.37, 9, false],
  ['Budapest', 'Hungary', 47.5, 19.04, 8, false],
  ['Milan', 'Italy', 45.46, 9.19, 6, false],
  ['Venice', 'Italy', 45.44, 12.33, 12, true],
  ['Rome', 'Italy', 41.9, 12.5, 8, false],
  ['Palermo', 'Italy', 38.12, 13.36, 8, true],
  ['Athens', 'Greece', 37.98, 23.73, 9, true],
  ['Thessaloniki', 'Greece', 40.64, 22.94, 8, true],
  ['Istanbul', 'Türkiye', 41.01, 28.98, 12, true],
  ['Haifa', 'Israel', 32.79, 34.99, 11, true],
  ['Tunis', 'Tunisia', 36.81, 10.18, 8, true],
  ['Tangier', 'Morocco', 35.76, -5.83, 10, true],
];
const GROUPS = [
  { name: 'Waterbirds', inland: 5, coast: 9, size: [8, 140] },
  { name: 'Songbirds', inland: 8, coast: 4, size: [3, 45] },
  { name: 'Shorebirds', inland: 1, coast: 7, size: [6, 110] },
  { name: 'Raptors', inland: 3, coast: 2, size: [1, 12] },
  { name: 'Owls', inland: 1.5, coast: 0.6, size: [1, 4] },
];

function pickGroup(coastal) {
  const weights = GROUPS.map((group) => (coastal ? group.coast : group.inland));
  let roll = random() * weights.reduce((a, b) => a + b, 0);
  return GROUPS.find((_, i) => (roll -= weights[i]) < 0) ?? GROUPS[0];
}

function surveyDate() {
  const year = [2022, 2023, 2023, 2024, 2024, 2024][Math.floor(random() * 6)];
  // Two passes a year: more surveys during spring and autumn migration.
  const month = [2, 3, 3, 4, 4, 5, 7, 8, 8, 9, 9, 10][Math.floor(random() * 12)];
  const day = 1 + Math.floor(random() * 28);
  return `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

const records = SITES.flatMap(([site, country, lat, lng, effort, coastal]) =>
  Array.from({ length: effort }, () => {
    const group = pickGroup(coastal);
    const [low, high] = group.size;
    return {
      site,
      country,
      latitude: (lat + between(-0.28, 0.28)).toFixed(4),
      longitude: (lng + between(-0.35, 0.35)).toFixed(4),
      bird_group: group.name,
      count: Math.round(low + (high - low) * random() ** 2),
      observed_on: surveyDate(),
    };
  }),
).sort((a, b) => a.observed_on.localeCompare(b.observed_on));

// Deliberate problems, so that the data quality report has something real to show.
Object.assign(records[40], { site: 'Cambridge', country: '', latitude: '', longitude: '' });
Object.assign(records[95], { site: 'Cambridge', country: '', latitude: '', longitude: '' });
Object.assign(records[150], { site: 'Valletta', country: 'Malta', latitude: '', longitude: '' });
records[210].latitude = String(Number(records[210].latitude) * 10); // slipped decimal point
records[260].count = 'n/a';

const header = ['survey_id', ...Object.keys(records[0])];
const lines = records.map((record, i) =>
  [`SYN-${String(i + 1).padStart(4, '0')}`, ...Object.values(record)].join(','),
);
writeFileSync(
  new URL('../src/demo.csv', import.meta.url),
  [header.join(','), ...lines].join('\n') + '\n',
);

mkdirSync(new URL('../public/examples/', import.meta.url), { recursive: true });
writeFileSync(
  new URL('../public/examples/place-names.csv', import.meta.url),
  `city,country,visitors,exhibition,year
Reykjavík,Iceland,120,Maps of the North,2023
São Paulo,Brazil,340,Maps of the North,2023
Cambridge,,95,Paper Cities,2023
Springfield,United States,60,Paper Cities,2023
København,Denmark,210,Maps of the North,2024
Kyōto,Japan,280,Paper Cities,2024
חיפה,ישראל,150,Paper Cities,2024
Αθήνα,Ελλάδα,175,Maps of the North,2024
`,
);
console.log(`${records.length} demo records written`);
