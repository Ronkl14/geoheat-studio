import type * as L from 'leaflet';

export type MarkerGlyph = {
  lat: number;
  lng: number;
  count: number;
  radius: number;
  color: string;
};
export type ImageOptions = {
  map: L.Map;
  heat: { canvas: HTMLCanvasElement; opacity: number } | null;
  glyphs: MarkerGlyph[];
  muted: boolean;
  title: string;
  subtitle: string;
  attribution: string;
  legend: { colors: readonly (readonly [number, string])[]; label: string } | null;
  categories: { label: string; color: string }[];
};

const SCALE = 2;
const FOOTER = 64;
const KEY_ROW = 18;
const FONT = 'system-ui, "Segoe UI", Roboto, sans-serif';

/** Draws the current map view, a legend and the required attribution into a PNG. */
export function renderMapImage(options: ImageOptions): Promise<Blob> {
  const { map, heat, glyphs, muted } = options;
  const { x: width, y: height } = map.getSize();
  const canvas = document.createElement('canvas');
  const keys = layoutKeys(options.categories, width);
  const footer = FOOTER + (keys.length ? (keys[keys.length - 1].row + 1) * KEY_ROW + 4 : 0);
  canvas.width = width * SCALE;
  canvas.height = (height + footer) * SCALE;
  const context = canvas.getContext('2d')!;
  context.scale(SCALE, SCALE);
  context.fillStyle = '#eceeee';
  context.fillRect(0, 0, width, height);

  const frame = map.getContainer().getBoundingClientRect();
  const tiles = map
    .getPane('tilePane')!
    .querySelectorAll<HTMLImageElement | HTMLCanvasElement>('img.leaflet-tile-loaded, canvas');
  for (const tile of tiles) {
    const box = tile.getBoundingClientRect();
    if (!(tile instanceof HTMLImageElement) || tile.naturalWidth)
      context.drawImage(tile, box.left - frame.left, box.top - frame.top, box.width, box.height);
  }
  if (muted) muteColors(context, canvas.width, height * SCALE);
  if (heat) {
    context.globalAlpha = heat.opacity;
    context.drawImage(heat.canvas, 0, 0, width, height);
    context.globalAlpha = 1;
  }

  context.textAlign = 'center';
  context.textBaseline = 'middle';
  for (const glyph of glyphs) {
    const { x, y } = map.latLngToContainerPoint([glyph.lat, glyph.lng]);
    if (x < -40 || y < -40 || x > width + 40 || y > height + 40) continue;
    context.beginPath();
    context.arc(x, y, glyph.radius, 0, Math.PI * 2);
    context.fillStyle = glyph.color;
    context.fill();
    context.lineWidth = 1.5;
    context.strokeStyle = '#ffffff';
    context.stroke();
    if (glyph.count > 1 && glyph.radius >= 12) {
      context.fillStyle = '#ffffff';
      context.font = `600 11px ${FONT}`;
      context.fillText(String(glyph.count), x, y + 0.5);
    }
  }
  context.fillStyle = '#ffffff';
  context.fillRect(0, height, width, footer);
  drawFooter(context, options, width, height);
  drawKeys(context, keys, height + FOOTER + 4);

  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('The image could not be created.'))),
      'image/png',
    );
  });
}

/** Matches the CSS used on screen for the muted basemap (`grayscale(1)` at 70% opacity). */
function muteColors(context: CanvasRenderingContext2D, width: number, height: number) {
  const image = context.getImageData(0, 0, width, height);
  const { data } = image;
  for (let i = 0; i < data.length; i += 4) {
    const luminance = 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
    data[i] = data[i + 1] = data[i + 2] = luminance * 0.7 + 237 * 0.3;
  }
  context.putImageData(image, 0, 0);
}

function drawFooter(
  context: CanvasRenderingContext2D,
  { title, subtitle, attribution, legend }: ImageOptions,
  width: number,
  top: number,
) {
  context.textAlign = 'left';
  context.fillStyle = '#16212b';
  context.font = `600 14px ${FONT}`;
  context.fillText(title, 14, top + 18, width * 0.55);
  context.font = `12px ${FONT}`;
  context.fillStyle = '#4c5a66';
  context.fillText(subtitle, 14, top + 36, width * 0.55);
  context.font = `10px ${FONT}`;
  context.fillText(
    [attribution, 'Made with GeoHeat Studio'].filter(Boolean).join('  |  '),
    14,
    top + 53,
    width - 28,
  );

  if (legend) {
    const x = width - 14;
    const barWidth = Math.min(150, width * 0.3);
    const gradient = context.createLinearGradient(x - barWidth, 0, x, 0);
    for (const [at, color] of legend.colors) gradient.addColorStop((at - 0.2) / 0.8, color);
    context.fillStyle = gradient;
    context.fillRect(x - barWidth, top + 12, barWidth, 9);
    context.fillStyle = '#4c5a66';
    context.font = `11px ${FONT}`;
    context.fillText('Low', x - barWidth, top + 32);
    context.textAlign = 'right';
    context.fillText(`High ${legend.label}`, x, top + 32);
  }
}

type Key = { label: string; color: string; x: number; row: number };
const KEY_WIDTH = 150;

/** Places the category key below the title in as many rows as the image width requires. */
function layoutKeys(categories: ImageOptions['categories'], width: number): Key[] {
  const perRow = Math.max(1, Math.floor((width - 28) / KEY_WIDTH));
  return categories.map((category, index) => ({
    ...category,
    x: 14 + (index % perRow) * KEY_WIDTH,
    row: Math.floor(index / perRow),
  }));
}

function drawKeys(context: CanvasRenderingContext2D, keys: Key[], top: number) {
  context.font = `11px ${FONT}`;
  context.textAlign = 'left';
  for (const { label, color, x, row } of keys) {
    const y = top + row * KEY_ROW + 5;
    context.fillStyle = color;
    context.beginPath();
    context.arc(x + 4, y, 4, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = '#4c5a66';
    context.fillText(label, x + 13, y + 0.5, KEY_WIDTH - 24);
  }
}
