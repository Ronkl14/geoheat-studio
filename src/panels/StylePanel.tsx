import type { CSSProperties } from 'react';
import { Check } from 'lucide-react';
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
      <label className="switch">
        <b>Heatmap</b>
        <input
          type="checkbox"
          role="switch"
          aria-label="Show heatmap"
          checked={style.showHeat}
          onChange={(e) => onChange({ showHeat: e.target.checked })}
        />
      </label>
      <fieldset disabled={!style.showHeat} className="group">
        <legend className="sr-only">Heatmap settings</legend>
        <label className="field row">
          <span>Weight</span>
          <select
            value={style.weighted && hasValueColumn ? 'value' : 'count'}
            disabled={!hasValueColumn}
            onChange={(e) => onChange({ weighted: e.target.value === 'value' })}
          >
            <option value="value">Value column</option>
            <option value="count">Row count</option>
          </select>
          {!hasValueColumn && <small>Choose a value column to weight the heatmap.</small>}
        </label>
        <div className="palettes" role="radiogroup" aria-label="Colors">
          <p>
            <span>Colors</span> {palettes[style.palette].label}
          </p>
          {(Object.keys(palettes) as PaletteName[]).map((name) => (
            <label key={name} title={palettes[name].label}>
              <input
                type="radio"
                name="palette"
                aria-label={palettes[name].label}
                checked={style.palette === name}
                onChange={() => onChange({ palette: name })}
              />
              <span style={{ background: paletteCss(name) }} />
            </label>
          ))}
        </div>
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
              style={{ '--level': `${((style[key] - min) / (max - min)) * 100}%` } as CSSProperties}
              onChange={(e) => onChange({ [key]: Number(e.target.value) })}
            />
          </label>
        ))}
      </fieldset>
      <label className="switch">
        <b>Markers</b>
        <input
          type="checkbox"
          role="switch"
          aria-label="Show markers"
          checked={style.showMarkers}
          onChange={(e) => onChange({ showMarkers: e.target.checked })}
        />
      </label>
      <div className="group">
        <label className="switch">
          <span>
            Group nearby markers
            <small>Very large numbers are always grouped</small>
          </span>
          <input
            type="checkbox"
            role="switch"
            aria-label="Group nearby markers"
            checked={style.cluster}
            disabled={!style.showMarkers}
            onChange={(e) => onChange({ cluster: e.target.checked })}
          />
        </label>
      </div>
      <h3>Base map</h3>
      <fieldset className="group choices">
        <legend className="sr-only">Base map</legend>
        {(Object.keys(basemaps) as BasemapName[]).map((name) => (
          <label key={name}>
            <input
              type="radio"
              name="basemap"
              checked={style.basemap === name}
              onChange={() => onChange({ basemap: name })}
            />
            <span>
              {basemaps[name].label}
              <small>{basemaps[name].detail}</small>
            </span>
            <Check size={16} aria-hidden />
          </label>
        ))}
      </fieldset>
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
