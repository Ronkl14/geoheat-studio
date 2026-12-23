import { ArrowRight } from 'lucide-react';
import Notice from '../components/Notice';
import QualitySummary, { type RowSelection } from '../components/QualitySummary';
import { isMappingComplete, type ColumnType } from '../data/columns';
import type { ColumnMapping, Dataset, MappedColumn } from '../data/types';
import type { Workspace } from '../hooks/useWorkspace';

const FIELDS: Record<MappedColumn, { title: string; expects?: ColumnType }> = {
  latitude: { title: 'Latitude', expects: 'number' },
  longitude: { title: 'Longitude', expects: 'number' },
  place: { title: 'Place name' },
  region: { title: 'State or region' },
  country: { title: 'Country' },
  value: { title: 'Value (weight)', expects: 'number' },
  category: { title: 'Category' },
  date: { title: 'Date or year', expects: 'date' },
};
const TYPE_LABEL: Record<ColumnType, string> = {
  number: 'number',
  date: 'date',
  text: 'text',
  empty: 'empty',
};

type Props = {
  workspace: Workspace;
  dataset: Dataset;
  mapping: ColumnMapping;
  onChange: (change: Partial<ColumnMapping>) => void;
  onShowRows: (selection: RowSelection) => void;
  onResolvePlaces: () => void;
};

export default function ColumnsPanel({
  workspace,
  dataset,
  mapping,
  onChange: changeMapping,
  onShowRows,
  onResolvePlaces,
}: Props) {
  const { profiles, formats, quality } = workspace;
  const complete = isMappingComplete(mapping);
  const required: MappedColumn[] =
    mapping.mode === 'coordinates' ? ['latitude', 'longitude'] : ['place', 'region', 'country'];
  const optional: MappedColumn[] =
    mapping.mode === 'coordinates'
      ? ['value', 'category', 'date', 'place', 'region', 'country']
      : ['value', 'category', 'date'];

  const renderField = (field: MappedColumn) => {
    const { title, expects } = FIELDS[field];
    const profile = profiles.find(({ name }) => name === mapping[field]);
    const mismatch =
      field === 'value' && profile && profile.type !== expects && profile.type !== 'empty';
    return (
      <label className="field row" key={field}>
        <span>{title}</span>
        <select
          aria-label={title}
          value={mapping[field]}
          onChange={(e) => changeMapping({ [field]: e.target.value })}
        >
          <option value="">Not used</option>
          {profiles.map(({ name, type }) => (
            <option key={name} value={name}>
              {name} ({TYPE_LABEL[type]})
            </option>
          ))}
        </select>
        {profile && (
          <small dir="auto">
            {profile.samples.length ? `e.g. ${profile.samples.join(', ')}` : 'This column is empty'}
          </small>
        )}
        {mismatch && <small className="warn">Most cells in this column are not numbers.</small>}
      </label>
    );
  };

  return (
    <>
      <fieldset className="segmented">
        <legend>Locations are given as</legend>
        {(['coordinates', 'places'] as const).map((mode) => (
          <label key={mode}>
            <input
              type="radio"
              name="location-mode"
              checked={mapping.mode === mode}
              onChange={() => changeMapping({ mode })}
            />
            <span>{mode === 'coordinates' ? 'Coordinates' : 'Place names'}</span>
          </label>
        ))}
      </fieldset>
      <div className="group">{required.map(renderField)}</div>
      {!complete && (
        <Notice tone="warning">
          {mapping.mode === 'coordinates'
            ? 'Choose the latitude and longitude columns to put your rows on the map. No coordinates in your file? Switch to Place names.'
            : 'Choose the column that holds the place names.'}
        </Notice>
      )}
      {mapping.mode === 'places' && complete && workspace.pending.length > 0 && (
        <button className="button primary wide" onClick={onResolvePlaces}>
          Match places to locations <ArrowRight size={16} aria-hidden />
        </button>
      )}
      <h3>Optional columns</h3>
      <p className="hint">
        The value sets how strongly a row counts in the heatmap. Without one, every row counts once.
      </p>
      <div className="group">{optional.map(renderField)}</div>

      {formats?.numberAmbiguous && (
        <Notice tone="warning">
          Values such as “1,234” could mean 1234 or 1.234. They are read as 1234 (or, with a point,
          as decimals). Change it below if that is wrong.
        </Notice>
      )}
      {formats?.dateAmbiguous && (
        <Notice tone="warning">
          Dates such as 03/04/2024 could be 3 April or March 4. Only the year is used until you
          choose the order below.
        </Notice>
      )}
      {(mapping.value || mapping.date) && (
        <div className="group">
          {mapping.value && (
            <label className="field row">
              <span>Number format</span>
              <select
                value={mapping.numberFormat}
                onChange={(e) =>
                  changeMapping({
                    numberFormat: e.target.value as ColumnMapping['numberFormat'],
                  })
                }
              >
                <option value="auto">
                  Automatic ({formats?.number === 'comma' ? '1.234,5' : '1,234.5'})
                </option>
                <option value="dot">1,234.5</option>
                <option value="comma">1.234,5</option>
              </select>
            </label>
          )}
          {mapping.date && (
            <label className="field row">
              <span>Date order</span>
              <select
                value={mapping.dateOrder}
                onChange={(e) =>
                  changeMapping({ dateOrder: e.target.value as ColumnMapping['dateOrder'] })
                }
              >
                <option value="auto">Automatic</option>
                <option value="dmy">Day first</option>
                <option value="mdy">Month first</option>
              </select>
            </label>
          )}
        </div>
      )}
      {complete && (
        <QualitySummary
          key={dataset.id}
          quality={quality}
          mapping={mapping}
          onChange={changeMapping}
          onShowRows={onShowRows}
          onResolvePlaces={onResolvePlaces}
        />
      )}
    </>
  );
}
