import type { BasemapName } from './basemaps';
import type { PaletteName } from './palettes';

export type MapStyle = {
  showHeat: boolean;
  weighted: boolean;
  palette: PaletteName;
  radius: number;
  blur: number;
  intensity: number;
  opacity: number;
  showMarkers: boolean;
  cluster: boolean;
  basemap: BasemapName;
};

export const DEFAULT_STYLE: MapStyle = {
  showHeat: true,
  weighted: true,
  palette: 'plasma',
  radius: 18,
  blur: 22,
  intensity: 1,
  opacity: 0.75,
  showMarkers: true,
  cluster: false,
  basemap: 'muted',
};
