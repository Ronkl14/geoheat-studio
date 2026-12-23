import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Loader2, Search, Undo2 } from 'lucide-react';
import Notice from '../components/Notice';
import { isInRange, parseCoordinate } from '../data/coordinates';
import { formatCount, plural } from '../data/format';
import type { PlaceGroup } from '../data/mapping';
import type { PlaceMatch } from '../data/types';
import type { Workspace } from '../hooks/useWorkspace';
import { createGeocoder, type PlaceCandidate } from '../services/geocode';

const geocoder = createGeocoder();
const describe = (group: { place: string; country: string }) =>
  [group.place, group.country].filter(Boolean).join(', ');

export default function PlacesPanel({ workspace }: { workspace: Workspace }) {
  const { pending, matches, setMatch, removeMatch } = workspace;
  const [selected, setSelected] = useState('');
  const [lastMatch, setLastMatch] = useState('');
  const current = pending.find(({ key }) => key === selected) ?? pending[0];
  const matched = Object.entries(matches ?? {});

  return (
    <>
      <p className="hint">
        Look up each place and confirm the right location. Nothing is placed on the map without your
        choice.
      </p>
      <p role="status" className="hint strong">
        {lastMatch && `${lastMatch} matched. `}
        {pending.length ? `${plural(pending.length, 'place')} left to match.` : 'No places left.'}
      </p>
      {current && (
        <>
          <label className="field">
            <span>Place in your data</span>
            <select value={current.key} onChange={(e) => setSelected(e.target.value)}>
              {pending.map((group) => (
                <option key={group.key} value={group.key}>
                  {describe(group)} ({plural(group.count, 'row')})
                </option>
              ))}
            </select>
          </label>
          {/* The key discards the search and its results as soon as another place is selected. */}
          <PlaceSearch
            key={current.key}
            group={current}
            focusOnMount={Boolean(lastMatch)}
            onMatch={(match) => {
              setMatch(current.key, { ...match, place: describe(current) });
              setLastMatch(describe(current));
              setSelected('');
            }}
          />
        </>
      )}
      {matched.length > 0 && (
        <>
          <h3>Matched places</h3>
          <ul className="matches">
            {matched.map(([key, match]) => (
              <li key={key}>
                <div>
                  <strong dir="auto">{match.place}</strong>
                  <span dir="auto">{match.name}</span>
                </div>
                <button
                  className="icon-button"
                  title="Undo match"
                  onClick={() => {
                    removeMatch(key);
                    setLastMatch('');
                    setSelected(key);
                  }}
                >
                  <Undo2 size={16} aria-label="Undo match" />
                </button>
              </li>
            ))}
          </ul>
          <p className="hint">
            Matches are kept until you close the page. Export the mapped rows to keep the
            coordinates with your data.
          </p>
        </>
      )}
      <p className="hint">
        Searching sends only the text in the search box to the public{' '}
        <a href="https://nominatim.org/" target="_blank" rel="noreferrer">
          Nominatim
        </a>{' '}
        service. It is meant for occasional lookups, one per second at most. Results ©{' '}
        <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">
          OpenStreetMap contributors
        </a>
        .
      </p>
    </>
  );
}

type SearchProps = {
  group: PlaceGroup;
  focusOnMount: boolean;
  onMatch: (match: PlaceMatch) => void;
};

function PlaceSearch({ group, focusOnMount, onMatch }: SearchProps) {
  const [query, setQuery] = useState(describe(group));
  const [result, setResult] = useState<{ query: string; candidates: PlaceCandidate[] } | null>(
    null,
  );
  const [error, setError] = useState('');
  const [searching, setSearching] = useState(false);
  const job = useRef<AbortController | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (focusOnMount) button.current?.focus();
    return () => job.current?.abort();
  }, [focusOnMount]);

  async function search(event: FormEvent) {
    event.preventDefault();
    job.current?.abort();
    const controller = new AbortController();
    job.current = controller;
    setSearching(true);
    setError('');
    setResult(null);
    try {
      const candidates = await geocoder.search(query, controller.signal);
      if (!controller.signal.aborted) setResult({ query, candidates });
    } catch (problem) {
      if (!controller.signal.aborted)
        setError(problem instanceof Error ? problem.message : 'The place search failed.');
    } finally {
      if (job.current === controller) setSearching(false);
    }
  }

  return (
    <>
      <form className="search" onSubmit={search}>
        <label className="field">
          <span>Search for</span>
          <input value={query} dir="auto" onChange={(e) => setQuery(e.target.value)} />
        </label>
        <button
          ref={button}
          className="button primary"
          disabled={!query.trim() || searching}
          type="submit"
        >
          {searching ? (
            <Loader2 size={16} className="spin" aria-hidden />
          ) : (
            <Search size={16} aria-hidden />
          )}
          {searching ? 'Searching' : 'Search'}
        </button>
      </form>
      {error && <Notice tone="error">{error}</Notice>}
      <div role="status">
        {result?.candidates.length === 0 && (
          <Notice>
            Nothing found for “{result.query}”. Try another spelling, add the country, or enter
            coordinates below.
          </Notice>
        )}
        {result && result.candidates.length > 1 && (
          <p className="hint">
            {result.candidates.length} possible locations. Choose the right one for{' '}
            {plural(group.count, 'row')}.
          </p>
        )}
      </div>
      <ul className="candidates">
        {result?.candidates.map((candidate) => (
          <li key={`${candidate.lat},${candidate.lng},${candidate.kind}`}>
            <button onClick={() => onMatch(candidate)}>
              <span dir="auto">{candidate.name}</span>
              <small>
                {candidate.kind && `${candidate.kind} · `}
                {candidate.lat.toFixed(4)}, {candidate.lng.toFixed(4)}
              </small>
            </button>
          </li>
        ))}
      </ul>
      <ManualCoordinates count={group.count} onMatch={onMatch} />
    </>
  );
}

function ManualCoordinates({ count, onMatch }: { count: number; onMatch: SearchProps['onMatch'] }) {
  const [latitude, setLatitude] = useState('');
  const [longitude, setLongitude] = useState('');
  const lat = parseCoordinate(latitude, 'latitude');
  const lng = parseCoordinate(longitude, 'longitude');
  const valid =
    lat !== null && lng !== null && isInRange(lat, 'latitude') && isInRange(lng, 'longitude');
  return (
    <details>
      <summary>Enter coordinates instead</summary>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (valid) onMatch({ lat, lng, name: 'Coordinates entered by hand' });
        }}
      >
        <div className="field-pair">
          <label className="field">
            <span>Latitude</span>
            <input
              value={latitude}
              placeholder="52.2053"
              onChange={(e) => setLatitude(e.target.value)}
            />
          </label>
          <label className="field">
            <span>Longitude</span>
            <input
              value={longitude}
              placeholder="0.1218"
              onChange={(e) => setLongitude(e.target.value)}
            />
          </label>
        </div>
        {latitude && longitude && !valid && (
          <p className="hint warn">Latitude must be within ±90 and longitude within ±180.</p>
        )}
        <button className="button wide" disabled={!valid}>
          Use for {count === 1 ? 'this row' : `these ${formatCount(count)} rows`}
        </button>
      </form>
    </details>
  );
}
