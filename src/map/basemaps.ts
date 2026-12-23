type Basemap = {
  label: string;
  detail: string;
  url: string;
  attribution: string;
  muted?: boolean;
};

const OSM =
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>';
const OSM_TILES = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';

export const basemaps = {
  muted: {
    label: 'Muted',
    detail: 'Best for heatmaps',
    url: OSM_TILES,
    attribution: OSM,
    muted: true,
  },
  standard: { label: 'Standard', detail: 'OpenStreetMap colors', url: OSM_TILES, attribution: OSM },
  humanitarian: {
    label: 'Humanitarian',
    detail: 'More roads and buildings',
    url: 'https://{s}.tile.openstreetmap.fr/hot/{z}/{x}/{y}.png',
    attribution: `${OSM}, style by <a href="https://www.hotosm.org/">Humanitarian OpenStreetMap Team</a>, hosted by <a href="https://openstreetmap.fr/">OpenStreetMap France</a>`,
  },
  /** Drawn from a file served with the application, so nobody learns which area is viewed. */
  outline: {
    label: 'Land outline',
    detail: 'No outside requests',
    url: '',
    attribution:
      'Land: <a href="https://www.naturalearthdata.com/">Natural Earth</a>, public domain',
  },
} as const satisfies Record<string, Basemap>;
export type BasemapName = keyof typeof basemaps;

export function isMuted(name: BasemapName): boolean {
  return name === 'muted';
}

/** Attribution as plain text, for exported images. */
export function attributionText(name: BasemapName): string {
  return basemaps[name].attribution.replace(/<[^>]+>/g, '').replace('&copy;', '©');
}
