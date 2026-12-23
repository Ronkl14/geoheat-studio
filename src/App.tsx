import { useCallback, useMemo, useRef, useState } from 'react';
import { ChartNoAxesColumn, FileSpreadsheet, FolderOpen, Upload, X } from 'lucide-react';
import Header, { type ExportAction } from './components/Header';
import HelpDialog from './components/HelpDialog';
import Insights from './components/Insights';
import Legend from './components/Legend';
import MapControls from './components/MapControls';
import MapView, { type MapHandle, type Preview, type ViewBounds } from './components/MapView';
import Notice from './components/Notice';
import type { RowSelection } from './components/QualitySummary';
import RecordsTable from './components/RecordsTable';
import Tabs from './components/Tabs';
import { filterPoints, hasActiveFilters, NO_FILTERS, type Filters } from './data/filters';
import { formatCount, plural } from './data/format';
import { countCategories } from './data/stats';
import type { ColumnMapping, MappedPoint } from './data/types';
import { useFileDrop } from './hooks/useFileDrop';
import { useMediaQuery } from './hooks/useMediaQuery';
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
import { ACCEPTED_FILES } from './services/fileParsing.constants';

type SetupTab = 'data' | 'columns' | 'places';
type ExploreTab = 'summary' | 'filter' | 'style';
/** Below this width only one panel fits next to the map. */
const COMPACT = '(max-width: 1023px)';
/** Panels and the table are sheets that take turns below the map. */
const PHONE = '(max-width: 640px)';
const NO_COLUMNS: string[] = [];
const NO_ROWS: never[] = [];

export default function App() {
  const [setup, setSetup] = useState<SetupTab>('data');
  const [explore, setExplore] = useState<ExploreTab>('summary');
  const compact = useMediaQuery(COMPACT);
  const [open, setOpen] = useState(() => ({
    left: window.innerWidth > 640,
    right: window.innerWidth >= 1200,
  }));
  const phone = useMediaQuery(PHONE);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const [style, setStyle] = useState(DEFAULT_STYLE);
  const [view, setView] = useState<ViewBounds | null>(null);
  const [table, setTable] = useState<RowSelection | null>(null);
  const [help, setHelp] = useState(false);
  const [intro, setIntro] = useState(true);
  const [exportError, setExportError] = useState('');
  const map = useRef<MapHandle>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const show = (side: 'left' | 'right') => {
    if (phone) setTable(null);
    setOpen((current) =>
      compact ? { left: false, right: false, [side]: true } : { ...current, [side]: true },
    );
  };
  const toggle = (side: 'left' | 'right') =>
    open[side] ? setOpen({ ...open, [side]: false }) : show(side);
  const openTable = (selection: RowSelection) => {
    setTable(selection);
    if (phone) setOpen({ left: false, right: false });
  };
  const showSetup = (tab: SetupTab) => {
    setSetup(tab);
    show('left');
  };

  const workspace = useWorkspace((dataset) => {
    setFilters(NO_FILTERS);
    setTable(null);
    setExportError('');
    setPreview(null);
    if (dataset && !dataset.isDemo) showSetup('columns');
    else setSetup('data');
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

  /** A filter on a column that is no longer mapped would silently hide every row. */
  const changeMapping = (change: Partial<ColumnMapping>) => {
    const next = { ...filters };
    if ('category' in change) next.categories = null;
    if ('date' in change || 'dateOrder' in change) next.from = next.to = '';
    changeFilters(next);
    workspace.changeMapping(change);
  };

  const showPlaces = mapping?.mode === 'places' || pending.length > 0 || hasMatches(workspace);
  const setupTabs = [
    { name: 'data' as const, title: 'Data' },
    ...(dataset ? [{ name: 'columns' as const, title: 'Columns' }] : []),
    ...(dataset && showPlaces
      ? [
          {
            name: 'places' as const,
            title: 'Places',
            badge: pending.length > 0 && (
              <span className="badge" title={`${plural(pending.length, 'place')} to match`}>
                {formatCount(pending.length)}
              </span>
            ),
          },
        ]
      : []),
  ];
  const activeSetup = setupTabs.some(({ name }) => name === setup)
    ? setup
    : dataset
      ? 'columns'
      : 'data';
  const exploreTabs = [
    { name: 'summary' as const, title: 'Summary' },
    {
      name: 'filter' as const,
      title: 'Filter',
      badge: hasActiveFilters(filters) && (
        <span className="badge dot-badge" title="Filters are active">
          <span className="sr-only">(active)</span>
        </span>
      ),
    },
    { name: 'style' as const, title: 'Style' },
  ];
  const pickFile = () => fileInput.current?.click();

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

  return (
    <div className="app">
      <Header
        actions={actions}
        leftOpen={open.left}
        rightOpen={dataset ? open.right : undefined}
        onToggle={toggle}
        onHelp={() => setHelp(true)}
        title={
          dataset && (
            <>
              <strong dir="auto" title={dataset.name}>
                {dataset.name}
              </strong>
              <span className="document-count" role="status">
                <b>{formatCount(shown.length)}</b>
                {hasActiveFilters(filters) && ` of ${formatCount(mapped.length)}`} rows on the map
              </span>
            </>
          )
        }
      />
      <input
        ref={fileInput}
        type="file"
        accept={ACCEPTED_FILES}
        hidden
        aria-label="Data file"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (file) openFile(file);
        }}
      />
      <div className="workspace">
        <aside className="side left" aria-label="Data" hidden={!open.left}>
          <h2 className="sr-only">Data</h2>
          {setupTabs.length > 1 && (
            <Tabs
              id="setup"
              label="Prepare your data"
              tabs={setupTabs}
              active={activeSetup}
              onSelect={setSetup}
            />
          )}
          <div
            className="panel"
            id="setup-panel"
            {...(setupTabs.length > 1 && {
              role: 'tabpanel',
              'aria-labelledby': `setup-${activeSetup}`,
            })}
          >
            {activeSetup === 'data' && (
              <DataPanel
                workspace={workspace}
                onOpenFile={pickFile}
                onNext={() => setSetup('columns')}
                onHelp={() => setHelp(true)}
              />
            )}
            {activeSetup === 'columns' && dataset && mapping && (
              <ColumnsPanel
                workspace={workspace}
                dataset={dataset}
                mapping={mapping}
                onChange={changeMapping}
                onShowRows={openTable}
                onResolvePlaces={() => setSetup('places')}
              />
            )}
            {activeSetup === 'places' && dataset && (
              <PlacesPanel key={dataset.id} workspace={workspace} onPreview={setPreview} />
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
              preview={preview}
              fitKey={
                mapping
                  ? `${dataset?.id}|${mapping.mode}|${mapping.latitude}|${mapping.longitude}|${Object.keys(workspace.matches ?? {}).length}`
                  : ''
              }
              onViewChange={setView}
            />
            {dataset?.isDemo && intro && (
              <div className="intro material">
                <p>
                  <b>You are viewing synthetic demo data.</b> Open your own CSV or Excel file to map
                  it. It stays in this browser.
                </p>
                <button className="button small" onClick={pickFile}>
                  <FolderOpen size={15} aria-hidden /> Open a file
                </button>
                <button className="icon-button" onClick={() => setIntro(false)}>
                  <X size={16} aria-label="Dismiss" />
                </button>
              </div>
            )}
            <MapControls
              canFit={shown.length > 0}
              hasData={dataset !== null}
              tableOpen={table !== null}
              onZoom={(step) => map.current?.zoomBy(step)}
              onFit={() => map.current?.fit()}
              onToggleTable={() => (table ? setTable(null) : openTable('mapped'))}
            />
            {shown.length > 0 && !preview && (
              <Legend
                style={style}
                weightLabel={weightLabel}
                categories={categories}
                colors={colors}
                filters={filters}
                onToggleCategory={toggleCategory}
              />
            )}
            {!shown.length && !preview && (
              <div className="map-message material">
                {!dataset ? (
                  <>
                    <h2>No data yet</h2>
                    <p>Open a CSV or Excel file, or look around with the demo dataset.</p>
                    <button className="button primary" onClick={pickFile}>
                      <FolderOpen size={16} aria-hidden /> Open a file
                    </button>
                    <button className="button" onClick={workspace.loadDemo}>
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
                    <button className="button primary" onClick={() => showSetup('places')}>
                      Match places
                    </button>
                  </>
                ) : (
                  <>
                    <h2>No rows on the map yet</h2>
                    <p>Choose the columns that hold the locations.</p>
                    <button className="button primary" onClick={() => showSetup('columns')}>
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
          <aside className="side right" aria-label="Explore" hidden={!open.right}>
            <h2 className="sr-only">Explore</h2>
            <Tabs
              id="explore"
              label="Explore the map"
              tabs={exploreTabs}
              active={explore}
              onSelect={setExplore}
            />
            <div
              className="panel"
              id="explore-panel"
              role="tabpanel"
              aria-labelledby={`explore-${explore}`}
            >
              {explore === 'summary' && (
                <Insights points={shown} mapping={mapping} view={view} colors={colors} />
              )}
              {explore === 'filter' && (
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
              {explore === 'style' && (
                <StylePanel
                  style={style}
                  hasValueColumn={Boolean(mapping.value)}
                  onChange={(change) => setStyle((current) => ({ ...current, ...change }))}
                />
              )}
            </div>
          </aside>
        )}
      </div>
      {/* On phones the panels are sheets above this bar; the toolbar buttons are hidden. */}
      <nav className="bottom-bar" aria-label="Panels">
        <button aria-expanded={open.left} onClick={() => toggle('left')}>
          <FileSpreadsheet size={20} aria-hidden /> Data
          {pending.length > 0 && <span className="badge">{formatCount(pending.length)}</span>}
        </button>
        <button aria-expanded={open.right} disabled={!dataset} onClick={() => toggle('right')}>
          <ChartNoAxesColumn size={20} aria-hidden /> Explore
          {hasActiveFilters(filters) && <span className="badge dot-badge" />}
        </button>
      </nav>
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
