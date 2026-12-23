import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { guessMapping, profileColumns } from '../data/columns';
import { createDemoDataset } from '../data/demo';
import { applyPlaceMatches, mapRows, pendingPlaces, resolveFormats } from '../data/mapping';
import { assessQuality } from '../data/stats';
import type { ColumnMapping, Dataset, PlaceMatch, PlaceMatches } from '../data/types';
import type { ImportOptions } from '../services/fileParsing';
import { importFile } from '../services/importFile';

type Loaded = { dataset: Dataset; mapping: ColumnMapping; matches: PlaceMatches };

const load = (dataset: Dataset): Loaded => ({
  dataset,
  mapping: guessMapping(dataset.headers, dataset.rows),
  matches: {},
});

const LOSE_MATCHES = 'The locations you matched by hand will be lost. Continue?';

/** The dataset and everything derived from it: mapping, confirmed places, mapped rows. */
export function useWorkspace(onLoaded: (dataset: Dataset | null) => void) {
  const [loaded, setLoaded] = useState<Loaded | null>(() => load(createDemoDataset(1)));
  const [importing, setImporting] = useState('');
  const [error, setError] = useState('');
  const nextId = useRef(2);
  const file = useRef<File | null>(null);
  const job = useRef<AbortController | null>(null);

  const confirmReplace = () =>
    !loaded || !Object.keys(loaded.matches).length || window.confirm(LOSE_MATCHES);

  function show(next: Loaded | null) {
    job.current?.abort();
    setError('');
    setLoaded(next);
    onLoaded(next?.dataset ?? null);
  }

  async function open(source: File, options: ImportOptions = {}) {
    if (!confirmReplace()) return;
    job.current?.abort();
    const controller = new AbortController();
    job.current = controller;
    setError('');
    setImporting(source.name);
    try {
      const parsed = await importFile(source, options, controller.signal);
      file.current = source;
      const next = load({ id: nextId.current++, name: source.name, isDemo: false, ...parsed });
      const sameColumns = next.dataset.headers.join('\n') === loaded?.dataset.headers.join('\n');
      // Re-reading the same file with another encoding should not discard the user's mapping.
      if (sameColumns && loaded.dataset.name === source.name) next.mapping = loaded.mapping;
      show(next);
    } catch (problem) {
      if (!controller.signal.aborted)
        setError(
          `${source.name}: ${problem instanceof Error ? problem.message : 'The file could not be read.'}`,
        );
    } finally {
      if (job.current === controller) setImporting('');
    }
  }

  const update = useCallback((change: (current: Loaded) => Partial<Loaded>) => {
    setLoaded((current) => current && { ...current, ...change(current) });
  }, []);

  // Reloading the page starts over, which would silently discard the work of matching places.
  const hasMatches = Object.keys(loaded?.matches ?? {}).length > 0;
  useEffect(() => {
    if (!hasMatches) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [hasMatches]);

  const dataset = loaded?.dataset ?? null;
  const mapping = loaded?.mapping ?? null;
  const matches = loaded?.matches ?? null;
  const unmatched = useMemo(
    () => (dataset && mapping ? mapRows(dataset.rows, mapping, dataset.rowNumbers) : []),
    [dataset, mapping],
  );
  const points = useMemo(
    () => (matches ? applyPlaceMatches(unmatched, matches) : unmatched),
    [unmatched, matches],
  );
  return {
    dataset,
    mapping,
    matches,
    points,
    importing,
    error,
    pending: useMemo(() => pendingPlaces(points), [points]),
    quality: useMemo(() => assessQuality(points), [points]),
    profiles: useMemo(
      () => (dataset ? profileColumns(dataset.headers, dataset.rows) : []),
      [dataset],
    ),
    formats: useMemo(
      () => (dataset && mapping ? resolveFormats(dataset.rows, mapping) : null),
      [dataset, mapping],
    ),
    openFile: (source: File) => open(source),
    reopen: (options: ImportOptions) => {
      if (file.current) void open(file.current, options);
    },
    cancelImport: () => {
      job.current?.abort();
      setImporting('');
    },
    loadDemo: () => {
      if (confirmReplace()) show(load(createDemoDataset(nextId.current++)));
    },
    clear: () => {
      if (confirmReplace()) show(null);
    },
    changeMapping: (change: Partial<ColumnMapping>) =>
      update((current) => ({ mapping: { ...current.mapping, ...change } })),
    setMatch: (key: string, match: PlaceMatch) =>
      update((current) => ({ matches: { ...current.matches, [key]: match } })),
    removeMatch: (key: string) =>
      update((current) => ({
        matches: Object.fromEntries(Object.entries(current.matches).filter(([k]) => k !== key)),
      })),
  };
}
export type Workspace = ReturnType<typeof useWorkspace>;
