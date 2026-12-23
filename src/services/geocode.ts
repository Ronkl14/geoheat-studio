import { isInRange } from '../data/coordinates.ts';

export type PlaceCandidate = { name: string; kind: string; lat: number; lng: number };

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
  const cache = new Map<string, PlaceCandidate[]>();
  let nextSlot = 0;

  async function search(query: string, signal: AbortSignal): Promise<PlaceCandidate[]> {
    const text = query.trim().replace(/\s+/g, ' ');
    const cached = cache.get(text.toLowerCase());
    if (cached) return cached;

    const url = new URL('https://nominatim.openstreetmap.org/search');
    url.search = new URLSearchParams({ q: text, format: 'jsonv2', limit: '5' }).toString();
    // Claim the slot only when really sending: a late timer must not shorten the next gap.
    do await delay(nextSlot - Date.now(), signal);
    while (Date.now() < nextSlot);
    const init = {
      signal: AbortSignal.any([signal, AbortSignal.timeout(timeout)]),
      headers: { Accept: 'application/json' },
    };
    let response: Response;
    try {
      nextSlot = Date.now() + minInterval;
      response = await request(url.toString(), init);
    } catch (error) {
      if (signal.aborted) throw error;
      throw new Error(
        'The place search service could not be reached. Check your connection and try again, or enter coordinates yourself.',
        { cause: error },
      );
    }
    if (response.status === 429 || response.status === 403) {
      nextSlot = Date.now() + 30_000;
      throw new Error(
        'The public search service is limiting requests. Wait a few minutes, or enter coordinates yourself.',
      );
    }
    if (!response.ok)
      throw new Error(`The place search failed (HTTP ${response.status}). Try again later.`);
    const candidates = readCandidates(await response.json().catch(() => null));
    cache.set(text.toLowerCase(), candidates);
    return candidates;
  }
  return { search };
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

export function readCandidates(json: unknown): PlaceCandidate[] {
  if (!Array.isArray(json))
    throw new Error('The place search returned an unexpected answer. Try again later.');
  return json.flatMap((entry: Record<string, unknown> | null) => {
    if (!entry || typeof entry.display_name !== 'string') return [];
    if (!entry.lat || !entry.lon) return [];
    const lat = Number(entry.lat);
    const lng = Number(entry.lon);
    if (!isInRange(lat, 'latitude') || !isInRange(lng, 'longitude')) return [];
    const kind = String(entry.addresstype ?? entry.type ?? '').replaceAll('_', ' ');
    return [{ name: entry.display_name, kind, lat, lng }];
  });
}
