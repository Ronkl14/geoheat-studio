import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Focus, Table2, Upload, X } from 'lucide-react';
import Header, { type ExportAction } from './components/Header';
import HelpDialog from './components/HelpDialog';
import Insights from './components/Insights';
import Legend from './components/Legend';
import MapView, { type MapHandle, type ViewBounds } from './components/MapView';
import Notice from './components/Notice';
import type { RowSelection } from './components/QualitySummary';
import RecordsTable from './components/RecordsTable';
import { filterPoints, hasActiveFilters, NO_FILTERS, type Filters } from './data/filters';
import { formatCount, plural } from './data/format';
import { countCategories } from './data/stats';
import type { MappedPoint } from './data/types';
import { useWorkspace } from './hooks/useWorkspace';
import { assignCategoryColors, CATEGORY_COLORS, palettes } from './map/palettes';
import { DEFAULT_STYLE } from './map/style';
import ColumnsPanel from './panels/ColumnsPanel';
import DataPanel from './panels/DataPanel';
import FilterPanel from './panels/FilterPanel';
import PlacesPanel from './panels/PlacesPanel';
import StylePanel from './panels/StylePanel';
import {
  createMappedCsv,
  createProblemsCsv,
  downloadBlob,
  downloadCsv,
} from './services/csvExport';

const TABS = {
  data: 'Data',
  columns: 'Columns',
  places: 'Places',
  filter: 'Filter',
  style: 'Style',
};
type Tab = keyof typeof TABS;
const NO_COLUMNS: string[] = [];
const NO_ROWS: never[] = [];

export default function App() {
  const [tab, setTab] = useState<Tab>('data');
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const [style, setStyle] = useState(DEFAULT_STYLE);
  const [view, setView] = useState<ViewBounds | null>(null);
  const [table, setTable] = useState<RowSelection | null>(null);
  const [help, setHelp] = useState(false);
  const [intro, setIntro] = useState(true);
  const [exportError, setExportError] = useState('');
  const map = useRef<MapHandle>(null);

  const workspace = useWorkspace((dataset) => {
    setFilters(NO_FILTERS);
    setTable(null);
    setExportError('');
    setTab(dataset && !dataset.isDemo ? 'columns' : 'data');
  });
  const { dataset, mapping, points, pending, quality, openFile } = workspace;
  const dragging = useFileDrop(openFile);

  const mapped = useMemo(() => points.filter((point) => point.status === 'ready'), [points]);
  const shown = useMemo(() => filterPoints(mapped, filters), [mapped, filters]);
  const categories = useMemo(() => countCategories(mapped), [mapped]);
  const colors = useMemo(() => assignCategoryColors(categories), [categories]);
  const extraColumns = useMemo(() => {
    if (!dataset || !mapping) return NO_COLUMNS;
    const used = new Set(Object.values(mapping));
    return dataset.headers.filter((header) => !used.has(header)).slice(0, 4);
  }, [dataset, mapping]);

  const changeFilters = useCallback((next: Filters) => {
    setExportError('');
    setFilters(next);
  }, []);
  const toggleCategory = (label: string) => {
    const all = categories.map((category) => category.label);
    const current = filters.categories ?? all;
    const next = current.includes(label)
      ? current.filter((name) => name !== label)
      : [...current, label];
    changeFilters({
      ...filters,
      categories: all.every((name) => next.includes(name)) ? null : next,
    });
  };

  const showPlaces = mapping?.mode === 'places' || pending.length > 0 || hasMatches(workspace);
  const tabs = (Object.keys(TABS) as Tab[]).filter((name) => {
    if (name === 'data') return true;
    return dataset !== null && (name !== 'places' || showPlaces);
  });
  const activeTab = tabs.includes(tab) ? tab : tabs.includes('columns') ? 'columns' : 'data';

  const weighted = style.weighted && Boolean(mapping?.value);
  const weightLabel = weighted ? `Density of ${mapping?.value}` : 'Density of rows';
  const baseName = (dataset?.name ?? 'data').replace(/\.[^.]+$/, '').replace(/\s+/g, '-');

  async function exportImage() {
    setExportError('');
    try {
      const blob = await map.current!.exportImage({
        title: dataset?.name ?? 'GeoHeat Studio',
        subtitle: `${plural(shown.length, 'mapped row')}${hasActiveFilters(filters) ? ` of ${formatCount(mapped.length)} (filtered)` : ''}${dataset?.isDemo ? ', synthetic data' : ''}`,
        legend: style.showHeat
          ? { colors: palettes[style.palette].colors, label: 'density' }
          : null,
        categories:
          style.showMarkers && categories.length > 1
            ? categories
                .slice(0, CATEGORY_COLORS.length)
                .map(({ label }) => ({ label, color: colors.get(label)! }))
            : [],
      });
      downloadBlob(blob, `${baseName}-map.png`);
    } catch (error) {
      console.error(error);
      setExportError(
        'The image could not be created. Wait until the map has loaded, or choose the land outline as base map and try again.',
      );
    }
  }

  const problems = quality.total - quality.ready;
  const actions: ExportAction[] = [
    {
      label: 'Mapped rows (CSV)',
      detail: `${plural(shown.length, 'row')}${hasActiveFilters(filters) ? ', current filters applied' : ', with coordinates'}`,
      disabled: !shown.length,
      run: () =>
        dataset &&
        mapping &&
        downloadCsv(
          createMappedCsv(shown, dataset.rows, dataset.headers, mapping),
          `${baseName}-mapped.csv`,
        ),
    },
    {
      label: 'Rows not on the map (CSV)',
      detail: `${plural(problems, 'row')}, with the reason`,
      disabled: !problems,
      run: () =>
        dataset &&
        downloadCsv(
          createProblemsCsv(points, dataset.rows, dataset.headers),
          `${baseName}-problems.csv`,
        ),
    },
    {
      label: 'Map image (PNG)',
      detail: 'The current view with legend and attribution',
      disabled: !dataset,
      run: () => void exportImage(),
    },
  ];

  const onTabKey = (event: KeyboardEvent) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (!step) return;
    const next = tabs[(tabs.indexOf(activeTab) + step + tabs.length) % tabs.length];
    setTab(next);
    document.getElementById(`tab-${next}`)?.focus();
  };

  return (
    <div className="app">
      <Header actions={actions} onHelp={() => setHelp(true)} />
      {dataset?.isDemo && intro && (
        <div className="intro">
          <p>
            <b>You are viewing synthetic demo data.</b> Open your own CSV or Excel file, check which
            columns hold the locations, then filter, style and export the map.
          </p>
          <button className="icon-button" onClick={() => setIntro(false)}>
            <X size={16} aria-label="Dismiss" />
          </button>
        </div>
      )}
      <div className={dataset ? 'workspace' : 'workspace empty'}>
        <aside className="sidebar" aria-label="Controls">
          <div className="tabs" role="tablist" aria-label="Steps" onKeyDown={onTabKey}>
            {tabs.map((name) => (
              <button
                key={name}
                id={`tab-${name}`}
                role="tab"
                aria-selected={activeTab === name}
                aria-controls="panel"
                tabIndex={activeTab === name ? 0 : -1}
                onClick={() => setTab(name)}
              >
                {TABS[name]}
                {name === 'places' && pending.length > 0 && (
                  <span className="badge" title={`${plural(pending.length, 'place')} to match`}>
                    {formatCount(pending.length)}
                  </span>
                )}
                {name === 'filter' && hasActiveFilters(filters) && (
                  <span className="badge dot-badge" title="Filters are active">
                    <span className="sr-only">(active)</span>
                  </span>
                )}
              </button>
            ))}
          </div>
          <div className="panel" id="panel" role="tabpanel" aria-labelledby={`tab-${activeTab}`}>
            {activeTab === 'data' && (
              <DataPanel
                workspace={workspace}
                onNext={() => setTab('columns')}
                onHelp={() => setHelp(true)}
              />
            )}
            {activeTab === 'columns' && dataset && mapping && (
              <ColumnsPanel
                workspace={workspace}
                dataset={dataset}
                mapping={mapping}
                onShowRows={setTable}
                onResolvePlaces={() => setTab('places')}
              />
            )}
            {activeTab === 'places' && dataset && (
              <PlacesPanel key={dataset.id} workspace={workspace} />
            )}
            {activeTab === 'filter' && mapping && (
              <FilterPanel
                points={mapped}
                shown={shown.length}
                total={mapped.length}
                categories={categories}
                colors={colors}
                filters={filters}
                hasCategoryColumn={Boolean(mapping.category)}
                onChange={changeFilters}
                onToggleCategory={toggleCategory}
              />
            )}
            {activeTab === 'style' && mapping && (
              <StylePanel
                style={style}
                hasValueColumn={Boolean(mapping.value)}
                onChange={(change) => setStyle((current) => ({ ...current, ...change }))}
              />
            )}
          </div>
        </aside>

        <main>
          <div className="map-area">
            <MapView
              ref={map}
              points={shown}
              rows={dataset?.rows ?? NO_ROWS}
              extraColumns={extraColumns}
              valueLabel={mapping?.value ?? ''}
              colors={colors}
              style={style}
              fitKey={
                mapping
                  ? `${dataset?.id}|${mapping.mode}|${mapping.latitude}|${mapping.longitude}|${Object.keys(workspace.matches ?? {}).length}`
                  : ''
              }
              onViewChange={setView}
            />
            {dataset && (
              <div className="map-tools">
                <button
                  className="button small"
                  disabled={!shown.length}
                  onClick={() => map.current?.fit()}
                >
                  <Focus size={15} aria-hidden /> Fit to data
                </button>
                <button
                  className="button small"
                  aria-pressed={table !== null}
                  onClick={() => setTable(table ? null : 'mapped')}
                >
                  <Table2 size={15} aria-hidden /> Table
                </button>
              </div>
            )}
            {shown.length > 0 && (
              <Legend
                style={style}
                weightLabel={weightLabel}
                categories={categories}
                colors={colors}
                filters={filters}
                onToggleCategory={toggleCategory}
              />
            )}
            {!shown.length && (
              <div className="map-message">
                {!dataset ? (
                  <>
                    <h2>No data yet</h2>
                    <p>Open a CSV or Excel file, or look around with the demo dataset.</p>
                    <button className="button primary" onClick={workspace.loadDemo}>
                      Load the demo dataset
                    </button>
                  </>
                ) : mapped.length ? (
                  <>
                    <h2>No rows match the filters</h2>
                    <button className="button primary" onClick={() => changeFilters(NO_FILTERS)}>
                      Clear filters
                    </button>
                  </>
                ) : pending.length ? (
                  <>
                    <h2>{plural(pending.length, 'place')} to match</h2>
                    <p>Your rows appear here once you confirm where each place is.</p>
                    <button className="button primary" onClick={() => setTab('places')}>
                      Match places
                    </button>
                  </>
                ) : (
                  <>
                    <h2>No rows on the map yet</h2>
                    <p>Choose the columns that hold the locations.</p>
                    <button className="button primary" onClick={() => setTab('columns')}>
                      Check columns
                    </button>
                  </>
                )}
              </div>
            )}
            {exportError && (
              <div className="map-alert">
                <Notice tone="error">{exportError}</Notice>
              </div>
            )}
          </div>
          {table && dataset && (
            <RecordsTable
              points={points}
              filtered={shown}
              selection={table}
              onSelect={setTable}
              onShowOnMap={(point: MappedPoint) => map.current?.showRecord(point)}
              onClose={() => setTable(null)}
            />
          )}
        </main>
        {dataset && mapping && (
          <Insights points={shown} mapping={mapping} view={view} colors={colors} />
        )}
      </div>
      {dragging && (
        <div className="drop-overlay">
          <Upload size={28} aria-hidden />
          Drop the file to open it
        </div>
      )}
      {help && <HelpDialog onClose={() => setHelp(false)} />}
    </div>
  );
}

function hasMatches({ matches }: { matches: object | null }): boolean {
  return Object.keys(matches ?? {}).length > 0;
}

/** Accepts files dropped anywhere, which also stops the browser from navigating to the file. */
function useFileDrop(onFile: (file: File) => void): boolean {
  const [dragging, setDragging] = useState(false);
  const latest = useRef(onFile);
  useEffect(() => {
    latest.current = onFile;
  });
  useEffect(() => {
    const hasFiles = (event: DragEvent) => event.dataTransfer?.types.includes('Files');
    const over = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      setDragging(true);
    };
    const leave = (event: DragEvent) => {
      if (!event.relatedTarget) setDragging(false);
    };
    const drop = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      setDragging(false);
      const file = event.dataTransfer?.files[0];
      if (file) latest.current(file);
    };
    window.addEventListener('dragover', over);
    window.addEventListener('dragleave', leave);
    window.addEventListener('drop', drop);
    return () => {
      window.removeEventListener('dragover', over);
      window.removeEventListener('dragleave', leave);
      window.removeEventListener('drop', drop);
    };
  }, []);
  return dragging;
}
