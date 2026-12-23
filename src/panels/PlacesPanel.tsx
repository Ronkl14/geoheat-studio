import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Loader2, Search, Undo2 } from 'lucide-react';
import type { Preview } from '../components/MapView';
import Notice from '../components/Notice';
import { isInRange, parseCoordinate } from '../data/coordinates';
import { countryCode, countryName, countryOptions } from '../data/countries';
import { describePlace, formatCount, plural } from '../data/format';
import { placeKey, type PlaceGroup } from '../data/mapping';
import type { PlaceMatch } from '../data/types';
import type { Workspace } from '../hooks/useWorkspace';
import {
  assessAnswer,
  createGeocoder,
  createPlaceQuery,
  simplerSpelling,
  type PlaceAnswer,
  type PlaceCandidate,
} from '../services/geocode';

const geocoder = createGeocoder();

type Props = { workspace: Workspace; onPreview: (preview: Preview | null) => void };

export default function PlacesPanel({ workspace, onPreview }: Props) {
  const { pending, points, matches, setMatch, removeMatch } = workspace;
  const [selected, setSelected] = useState('');
  const [lastMatch, setLastMatch] = useState('');
  /** Applies to places whose rows name no country, until the user picks another one. */
  const [assumedCountry, setAssumedCountry] = useState('');
  const [keepSearching, setKeepSearching] = useState(false);
  const current = pending.find(({ key }) => key === selected) ?? pending[0];
  const matched = Object.entries(matches ?? {});
  const usedKeys = useMemo(
    () => new Set(points.map((p) => (p.matchedName ? placeKey(p.place, p.country, p.region) : ''))),
    [points],
  );

  return (
    <>
      <p role="status" className="hint strong">
        {lastMatch && `${lastMatch} matched. `}
        {pending.length ? `${plural(pending.length, 'place')} left to match.` : 'No places left.'}
      </p>
      {current && (
        <>
          <p className="hint">
            Look up each place and confirm the right location. Nothing is placed on the map without
            your choice.
          </p>
          <label className="field">
            <span>Place in your data</span>
            <select dir="auto" value={current.key} onChange={(e) => setSelected(e.target.value)}>
              {pending.map((group) => (
                <option key={group.key} value={group.key}>
                  {describePlace(group)} ({plural(group.count, 'row')})
                </option>
              ))}
            </select>
          </label>
          {/* The key discards the search and its results as soon as another place is selected. */}
          <PlaceSearch
            key={current.key}
            group={current}
            assumedCountry={assumedCountry}
            onAssumeCountry={setAssumedCountry}
            focusOnMount={Boolean(lastMatch)}
            searchOnMount={Boolean(lastMatch) && keepSearching}
            onPreview={onPreview}
            onMatch={(match) => {
              setMatch(current.key, { ...match, place: describePlace(current) });
              setLastMatch(describePlace(current));
              setSelected('');
            }}
          />
          {(pending.length > 1 || keepSearching) && (
            <label className="check">
              <input
                type="checkbox"
                checked={keepSearching}
                onChange={(e) => setKeepSearching(e.target.checked)}
              />
              After each choice, search the next place
            </label>
          )}
        </>
      )}
      {matched.length > 0 && (
        <>
          <h3>Matched places</h3>
          <ul className="matches group">
            {matched.map(([key, match]) => (
              <li key={key}>
                <div>
                  <strong>
                    <bdi>{match.place}</bdi>
                  </strong>
                  <span title={match.name}>
                    <bdi>{match.name}</bdi>
                  </span>
                  {!usedKeys.has(key) && <span>Not used with the current columns</span>}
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
      <p className="hint fine">
        A search sends only the search text and the country to the public{' '}
        <a href="https://nominatim.org/" target="_blank" rel="noreferrer">
          Nominatim
        </a>{' '}
        service, which is meant for occasional lookups. Results ©{' '}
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
  assumedCountry: string;
  onAssumeCountry: (code: string) => void;
  focusOnMount: boolean;
  searchOnMount: boolean;
  onPreview: (preview: Preview | null) => void;
  onMatch: (match: PlaceMatch) => void;
};
type Result = { text: string; country: string; answer: PlaceAnswer };

function PlaceSearch({
  group,
  assumedCountry,
  onAssumeCountry,
  focusOnMount,
  searchOnMount,
  onPreview,
  onMatch,
}: SearchProps) {
  const initial = createPlaceQuery(group, assumedCountry);
  const [text, setText] = useState(initial.text);
  const [country, setCountry] = useState(initial.country);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState('');
  const [searching, setSearching] = useState(false);
  const job = useRef<AbortController | null>(null);
  const status = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const options = useMemo(() => countryOptions(), []);

  async function search(limitTo = country, wanted = text) {
    job.current?.abort();
    const controller = new AbortController();
    job.current = controller;
    setSearching(true);
    setError('');
    setResult(null);
    onPreview(null);
    // After an edit, names are compared with the edited text rather than with the file.
    const place = wanted === initial.text ? group.place : wanted.split(',')[0];
    try {
      const answer = await geocoder.search(
        { text: wanted, place, country: limitTo },
        controller.signal,
      );
      if (controller.signal.aborted) return;
      setResult({ text: wanted, country: limitTo, answer });
      if (answer.candidates.length) onPreview({ candidates: answer.candidates, active: -1 });
    } catch (problem) {
      if (!controller.signal.aborted)
        setError(problem instanceof Error ? problem.message : 'The place search failed.');
    } finally {
      if (job.current === controller) setSearching(false);
    }
  }
  const onMount = useRef(() => {
    if (focusOnMount) button.current?.focus();
    if (searchOnMount) void search();
  });
  useEffect(() => {
    onMount.current();
    return () => {
      job.current?.abort();
      onPreview(null);
    };
  }, [onPreview]);

  // On a phone the results would otherwise appear below the visible part of the sheet.
  useEffect(() => {
    if (result && window.innerWidth <= 640) status.current?.scrollIntoView({ block: 'start' });
  }, [result]);

  const candidates = result?.answer.candidates ?? [];
  const highlight = (active: number) => onPreview({ candidates, active });
  const verdict = result && assessAnswer(result.answer);
  const simpler = simplerSpelling(result?.text ?? '');
  const unknownCountry = group.country && !countryCode(group.country);

  return (
    <>
      <form
        className="search"
        onSubmit={(event: FormEvent) => {
          event.preventDefault();
          void search();
        }}
      >
        <label className="field">
          <span>Search for</span>
          <input value={text} dir="auto" onChange={(e) => setText(e.target.value)} />
        </label>
        <label className="field">
          <span>In</span>
          <select
            aria-label="Country to search in"
            value={country}
            onChange={(e) => {
              setCountry(e.target.value);
              if (!group.country) onAssumeCountry(e.target.value);
            }}
          >
            <option value="">All countries</option>
            {options.map(({ code, name }) => (
              <option key={code} value={code}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <button
          ref={button}
          className="button primary"
          disabled={!text.trim() || searching}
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
      {!group.country && country && !result && (
        <p className="hint">
          Your rows name no country. {countryName(country)} is used because you chose it; check that
          it is right for this place.
        </p>
      )}
      {unknownCountry && !result && (
        <p className="hint">
          “{group.country}” was not recognized as a country, so it is part of the search text.
        </p>
      )}
      {error && <Notice tone="error">{error}</Notice>}
      <div role="status" className="result-status" ref={status}>
        {result && <ResultSummary result={result} rows={group.count} />}
      </div>
      {(verdict === 'none' || verdict === 'no-town') && (
        <div className="alternatives">
          {simpler && (
            <button
              className="button wide"
              onClick={() => {
                setText(simpler);
                void search(country, simpler);
              }}
            >
              <span>
                Search “<bdi>{simpler}</bdi>”
              </span>
            </button>
          )}
          {result?.country && (
            <button
              className="button wide"
              onClick={() => {
                setCountry('');
                void search('');
              }}
            >
              Search in all countries
            </button>
          )}
        </div>
      )}
      {candidates.length > 0 && (
        <ol className="candidates group">
          {candidates.map((candidate, index) => (
            <li key={`${candidate.lat},${candidate.lng},${candidate.kind}`}>
              <button
                onClick={() => onMatch(candidate)}
                onPointerEnter={() => highlight(index)}
                onPointerLeave={() => highlight(-1)}
                onFocus={() => highlight(index)}
                onBlur={() => highlight(-1)}
              >
                <i aria-hidden>{index + 1}</i>
                <span>
                  <strong dir="auto">{candidate.title}</strong>
                  {candidate.area && <span dir="auto">{candidate.area}</span>}
                  <small>
                    {[candidate.kind, `${candidate.lat.toFixed(3)}, ${candidate.lng.toFixed(3)}`]
                      .filter(Boolean)
                      .join(' · ')}
                  </small>
                  <NameNote candidate={candidate} />
                </span>
              </button>
            </li>
          ))}
        </ol>
      )}
      <ManualCoordinates count={group.count} onMatch={onMatch} />
    </>
  );
}

function ResultSummary({ result, rows }: { result: Result; rows: number }) {
  const { text, country, answer } = result;
  const { candidates, more } = answer;
  if (!candidates.length)
    return (
      <Notice>
        Nothing found for “<bdi>{text}</bdi>”{country && ` in ${countryName(country)}`}. Try another
        spelling, or enter coordinates below.
      </Notice>
    );
  const verdict = assessAnswer(answer);
  if (verdict === 'no-town')
    return (
      <Notice tone="warning">
        No town called “<bdi>{text}</bdi>” was found. These results are streets, stations or places
        with another name. {!country && 'Choosing a country may help.'}
      </Notice>
    );
  if (verdict === 'ambiguous')
    return (
      <Notice tone="warning">
        Several places have this name. Compare them on the map before you choose
        {more && ', and add the state or region to the search if yours is missing'}.
      </Notice>
    );
  return (
    <p className="hint">
      {candidates.length === 1
        ? `1 location found. Confirm it for ${plural(rows, 'row')}.`
        : `${candidates.length} possible locations. Choose the right one for ${plural(rows, 'row')}.`}
    </p>
  );
}

function NameNote({ candidate: { match } }: { candidate: PlaceCandidate }) {
  if (match === 'exact') return null;
  return (
    <small className="caution">
      {match === 'similar' ? 'Similar name, check it' : 'Different name, check it'}
    </small>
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
