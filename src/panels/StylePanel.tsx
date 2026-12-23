import { basemaps, type BasemapName } from '../map/basemaps';
import { palettes, paletteCss, type PaletteName } from '../map/palettes';
import { DEFAULT_STYLE, type MapStyle } from '../map/style';

type Props = {
  style: MapStyle;
  hasValueColumn: boolean;
  onChange: (change: Partial<MapStyle>) => void;
};
type NumericKey = 'radius' | 'blur' | 'intensity' | 'opacity';
const SLIDERS: { key: NumericKey; label: string; min: number; max: number; step: number }[] = [
  { key: 'radius', label: 'Radius', min: 5, max: 60, step: 1 },
  { key: 'blur', label: 'Blur', min: 5, max: 60, step: 1 },
  { key: 'intensity', label: 'Intensity', min: 0.25, max: 4, step: 0.25 },
  { key: 'opacity', label: 'Opacity', min: 0.1, max: 1, step: 0.05 },
];
const display = (key: NumericKey, value: number) =>
  key === 'opacity'
    ? `${Math.round(value * 100)}%`
    : key === 'intensity'
      ? `${value}×`
      : `${value} px`;

export default function StylePanel({ style, hasValueColumn, onChange }: Props) {
  const isDefault = (Object.keys(DEFAULT_STYLE) as (keyof MapStyle)[]).every(
    (key) => style[key] === DEFAULT_STYLE[key],
  );
  return (
    <>
      <h3>Heatmap</h3>
      <label className="check">
        <input
          type="checkbox"
          checked={style.showHeat}
          onChange={(e) => onChange({ showHeat: e.target.checked })}
        />
        Show heatmap
      </label>
      <fieldset disabled={!style.showHeat} className="plain">
        <legend className="sr-only">Heatmap settings</legend>
        <label className="field">
          <span>Weight</span>
          <select
            value={style.weighted && hasValueColumn ? 'value' : 'count'}
            disabled={!hasValueColumn}
            onChange={(e) => onChange({ weighted: e.target.value === 'value' })}
          >
            <option value="value">By the value column</option>
            <option value="count">Every row counts once</option>
          </select>
          {!hasValueColumn && <small>Choose a value column to weight the heatmap.</small>}
        </label>
        <label className="field">
          <span>Colors</span>
          <select
            value={style.palette}
            onChange={(e) => onChange({ palette: e.target.value as PaletteName })}
          >
            {Object.entries(palettes).map(([name, { label }]) => (
              <option key={name} value={name}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <div className="ramp" style={{ background: paletteCss(style.palette) }} aria-hidden />
        {SLIDERS.map(({ key, label, min, max, step }) => (
          <label className="slider" key={key}>
            <span>{label}</span>
            <output aria-hidden>{display(key, style[key])}</output>
            <input
              type="range"
              aria-label={label}
              min={min}
              max={max}
              step={step}
              value={style[key]}
              aria-valuetext={display(key, style[key])}
              onChange={(e) => onChange({ [key]: Number(e.target.value) })}
            />
          </label>
        ))}
      </fieldset>
      <h3>Markers</h3>
      <label className="check">
        <input
          type="checkbox"
          checked={style.showMarkers}
          onChange={(e) => onChange({ showMarkers: e.target.checked })}
        />
        Show markers
      </label>
      <label className="check">
        <input
          type="checkbox"
          checked={style.cluster}
          disabled={!style.showMarkers}
          onChange={(e) => onChange({ cluster: e.target.checked })}
        />
        Group nearby markers
      </label>
      <p className="hint">Very large numbers of markers are always grouped.</p>
      <h3>Base map</h3>
      <label className="field">
        <span className="sr-only">Base map</span>
        <select
          value={style.basemap}
          onChange={(e) => onChange({ basemap: e.target.value as BasemapName })}
        >
          {Object.entries(basemaps).map(([name, { label }]) => (
            <option key={name} value={name}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <button className="button wide" disabled={isDefault} onClick={() => onChange(DEFAULT_STYLE)}>
        Reset appearance
      </button>
      <p className="hint">
        The heatmap shows where values concentrate, relative to the densest spot at the current
        zoom. It is not a statistical estimate, and it is not adjusted for population or survey
        effort.
      </p>
    </>
  );
}
