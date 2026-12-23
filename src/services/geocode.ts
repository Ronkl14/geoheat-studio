import { countryCode } from '../data/countries.ts';
import { isInRange } from '../data/coordinates.ts';
import { compareName, foldName, type NameMatch } from '../data/names.ts';

export type PlaceCandidate = {
  /** Full description, stored with a confirmed match. */
  name: string;
  /** The place itself, and where it is, for display. */
  title: string;
  area: string;
  kind: string;
  lat: number;
  lng: number;
  /** A city, town, village or similar, as opposed to a street, station or district. */
  settlement: boolean;
  /** Agreement between the searched name and any name OpenStreetMap knows the place by. */
  match: NameMatch;
  /** Lowercase two-letter code. */
  country: string;
};

export type PlaceQuery = {
  /** What to search for, normally the place followed by its region. */
  text: string;
  /** The place alone, to compare result names with. */
  place: string;
  /** Lowercase two-letter code that limits the search, or '' for the whole world. */
  country: string;
};

/**
 * The search for a place in a file. A recognized country limits the search instead of joining the
 * text, because "Haifa, IL" would otherwise compete with Illinois.
 */
export function createPlaceQuery(
  at: { place: string; region: string; country: string },
  fallbackCountry = '',
): PlaceQuery {
  const code = countryCode(at.country);
  return {
    text: [at.place, at.region, code ? '' : at.country].filter(Boolean).join(', '),
    place: at.place,
    country: code || (at.country ? '' : fallbackCountry),
  };
}

export type PlaceAnswer = {
  candidates: PlaceCandidate[];
  /** The service returned as many results as it was asked for, so there may be others. */
  more: boolean;
};

const LIMIT = 10;
const PAUSE = 60_000;

/**
 * Client for the public Nominatim service. Its usage policy allows light, user-triggered use
 * only: at most one request per second, no bulk or automatic lookups, and results should be
 * cached. Call `search` only in response to an explicit user action.
 * https://operations.osmfoundation.org/policies/nominatim/
 */
export function createGeocoder({
  fetch: request = (...args: Parameters<typeof fetch>) => fetch(...args),
  minInterval = 1100,
  timeout = 12000,
}: { fetch?: typeof fetch; minInterval?: number; timeout?: number } = {}) {
  const cache = new Map<string, unknown>();
  let nextSlot = 0;
  let pausedUntil = 0;

  async function search(query: PlaceQuery, signal: AbortSignal): Promise<PlaceAnswer> {
    const text = query.text.trim().replace(/\s+/g, ' ');
    const url = createSearchUrl(text, query.country);
    const key = url.toLowerCase();
    if (!cache.has(key)) cache.set(key, await load(url, signal));
    return readAnswer(cache.get(key), query.place || text);
  }

  async function load(url: string, signal: AbortSignal): Promise<unknown> {
    const refuseWhilePaused = () => {
      const seconds = Math.ceil((pausedUntil - Date.now()) / 1000);
      if (seconds > 0)
        throw new Error(
          `The public search service is limiting requests. Try again in ${seconds} seconds, or enter coordinates yourself.`,
        );
    };
    refuseWhilePaused();
    // Claim the slot only when really sending: a late timer must not shorten the next gap.
    do await delay(nextSlot - Date.now(), signal);
    while (Date.now() < nextSlot);
    refuseWhilePaused();
    const deadline = AbortSignal.timeout(timeout);
    let response: Response;
    let body: unknown;
    try {
      nextSlot = Date.now() + minInterval;
      response = await request(url, {
        signal: AbortSignal.any([signal, deadline]),
        headers: { Accept: 'application/json' },
      });
      body = response.ok ? await response.json().catch(rethrowAbort) : null;
    } catch (error) {
      if (signal.aborted) throw error;
      throw new Error(
        deadline.aborted
          ? 'The place search took too long to answer. Try again, or enter coordinates yourself.'
          : 'The place search service could not be reached. Check your connection and try again, or enter coordinates yourself.',
        { cause: error },
      );
    }
    if (response.status === 429 || response.status === 403) {
      pausedUntil = Date.now() + PAUSE;
      refuseWhilePaused();
    }
    if (!response.ok)
      throw new Error(`The place search failed (HTTP ${response.status}). Try again later.`);
    if (!Array.isArray(body))
      throw new Error('The place search returned an unexpected answer. Try again later.');
    return body;
  }
  return { search };
}

export function createSearchUrl(text: string, country: string): string {
  const url = new URL('https://nominatim.openstreetmap.org/search');
  url.search = new URLSearchParams({
    q: text,
    ...(country ? { countrycodes: country } : {}),
    format: 'jsonv2',
    limit: String(LIMIT),
    addressdetails: '1',
    namedetails: '1',
  }).toString();
  return url.toString();
}

/** An unreadable body is a bad answer, but a cancelled or timed-out one must stay an error. */
function rethrowAbort(error: unknown): null {
  if (error instanceof SyntaxError) return null;
  throw error;
}

function delay(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    const cancel = () => {
      clearTimeout(timer);
      reject(signal.reason);
    };
    const timer = setTimeout(
      () => {
        signal.removeEventListener('abort', cancel);
        resolve();
      },
      Math.max(0, ms),
    );
    signal.addEventListener('abort', cancel, { once: true });
  });
}

/** Larger areas that a file may name on purpose, such as Tokyo, which is a prefecture. */
const AREAS = new Set([
  'country',
  'state',
  'province',
  'region',
  'state district',
  'county',
  'island',
]);
const SETTLEMENTS = new Set(['city', 'town', 'village', 'hamlet', 'municipality', 'suburb', 'borough', 'city district', 'quarter', 'neighbourhood', 'isolated dwelling', 'locality']); // prettier-ignore

type Entry = Record<string, unknown>;
const isObject = (value: unknown): value is Entry => typeof value === 'object' && value !== null;
const texts = (value: unknown) =>
  isObject(value) ? Object.values(value).filter((text) => typeof text === 'string') : [];

function readEntry(entry: unknown, place: string): PlaceCandidate | null {
  if (!isObject(entry) || typeof entry.display_name !== 'string') return null;
  if (!entry.lat || !entry.lon) return null;
  const lat = Number(entry.lat);
  const lng = Number(entry.lon);
  if (!isInRange(lat, 'latitude') || !isInRange(lng, 'longitude')) return null;
  const address = isObject(entry.address) ? entry.address : {};
  const [first, ...rest] = entry.display_name.split(', ');
  const kind = String(entry.addresstype ?? entry.type ?? '').replaceAll('_', ' ');
  const names = [first, ...texts(entry.namedetails)].flatMap((name) => name.split(';'));
  return {
    name: entry.display_name,
    title: first,
    area: rest.filter((part) => part !== address.postcode).join(', '),
    kind,
    lat,
    lng,
    settlement: SETTLEMENTS.has(kind),
    match: compareName(place, names),
    country: String(address.country_code ?? ''),
  };
}

/** Closer than this, two entries for the searched name are the same place entered twice. */
const DUPLICATE_KM = 5;
/** Closer than this, they are a town and its surroundings rather than two towns. */
const NEARBY_KM = 20;
/** The built-up place itself, whose position is preferred to the center of a wide boundary. */
const TOWNS = new Set(['city', 'town', 'village', 'hamlet']);

function isNamesake(a: PlaceCandidate, b: PlaceCandidate, within: number): boolean {
  const sameName = foldName(a.title) === foldName(b.title);
  return (
    a.settlement &&
    b.settlement &&
    a.country === b.country &&
    (sameName || (a.match === 'exact' && b.match === 'exact')) &&
    distanceKm(a, b) <= within
  );
}

/**
 * OpenStreetMap often holds one town twice, as a boundary and as a place, sometimes under two
 * spellings. Listing both would look like a choice between two towns.
 */
function mergeDuplicates(entries: PlaceCandidate[]): PlaceCandidate[] {
  const kept: PlaceCandidate[] = [];
  for (const entry of entries) {
    const index = kept.findIndex((other) => isNamesake(other, entry, NEARBY_KM));
    if (index < 0) {
      kept.push(entry);
      continue;
    }
    const isBetter = TOWNS.has(entry.kind) && !TOWNS.has(kept[index].kind);
    if (isNamesake(kept[index], entry, DUPLICATE_KM)) {
      if (isBetter) kept[index] = entry;
    } else kept.splice(isBetter ? index : index + 1, 0, entry);
  }
  return kept;
}

export function distanceKm(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number },
): number {
  const rad = Math.PI / 180;
  const h =
    Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lng - a.lng) * rad) / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function readAnswer(json: unknown, place: string): PlaceAnswer {
  if (!Array.isArray(json))
    throw new Error('The place search returned an unexpected answer. Try again later.');
  const entries = json
    .map((entry) => readEntry(entry, place))
    .filter((entry) => entry !== null)
    // Towns before stations and streets; otherwise the service's own order of importance.
    .sort((a, b) => Number(b.settlement) - Number(a.settlement));
  return { more: json.length >= LIMIT, candidates: mergeDuplicates(entries) };
}

export type Verdict = 'none' | 'no-town' | 'ambiguous' | 'match';

/**
 * What the results mean for a place name:
 * `no-town`: only streets, stations or differently named places were found, which are easily
 * mistaken for the town; `ambiguous`: towns in different areas share the name.
 */
export function assessAnswer({ candidates }: PlaceAnswer): Verdict {
  if (!candidates.length) return 'none';
  const named = candidates.filter(({ match }) => match !== 'different');
  const towns = named.filter(({ settlement }) => settlement);
  if (!towns.length) return named.some(({ kind }) => AREAS.has(kind)) ? 'match' : 'no-town';
  const first = towns[0];
  const rival = towns.some(
    (town) =>
      (TOWNS.has(town.kind) || town.kind === 'municipality') && distanceKm(first, town) > NEARBY_KM,
  );
  return rival ? 'ambiguous' : 'match';
}

/** "Modi'in" is searched as "Modi in". Offers the spelling without apostrophes as another try. */
export function simplerSpelling(text: string): string {
  const simpler = text.replace(/(\p{L})['’‘`´ʼʻ׳](?=\p{L})/gu, '$1');
  return simpler === text ? '' : simpler;
}
