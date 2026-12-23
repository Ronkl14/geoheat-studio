import * as L from 'leaflet';
import { binHeat, type HeatBin } from './geometry';
import { palettes, type PaletteName } from './palettes';

export type HeatPoint = { lat: number; lng: number; weight: number };
export type HeatStyle = {
  palette: PaletteName;
  radius: number;
  blur: number;
  intensity: number;
  opacity: number;
};

/** Private Leaflet method that its own image overlays use to follow the zoom animation. */
type AnimatedMap = L.Map & {
  _latLngToNewLayerPoint(latlng: L.LatLng, zoom: number, center: L.LatLng): L.Point;
};

function createStamp(radius: number, blur: number): HTMLCanvasElement {
  const reach = radius + blur;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = reach * 2;
  const context = canvas.getContext('2d')!;
  const gradient = context.createRadialGradient(reach, reach, 0, reach, reach, reach);
  // A smooth bell-shaped falloff; `radius` sets how much of it stays solid.
  const solid = radius / reach;
  for (let i = 0; i <= 10; i++) {
    const t = i / 10;
    const edge = Math.max(0, (t - solid * 0.4) / (1 - solid * 0.4));
    gradient.addColorStop(t, `rgba(0,0,0,${(1 - edge) ** 2 * (1 + 2 * edge)})`);
  }
  context.fillStyle = gradient;
  context.fillRect(0, 0, reach * 2, reach * 2);
  return canvas;
}

function createColorTable(palette: PaletteName): Uint8ClampedArray {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 1;
  const context = canvas.getContext('2d', { willReadFrequently: true })!;
  const gradient = context.createLinearGradient(0, 0, 256, 0);
  for (const [at, color] of palettes[palette].colors) gradient.addColorStop(at, color);
  context.fillStyle = gradient;
  context.fillRect(0, 0, 256, 1);
  return context.getImageData(0, 0, 256, 1).data;
}

/**
 * Density heatmap drawn on a canvas that covers the map view.
 *
 * Colors are relative to the densest spot of the displayed dataset at the current zoom level.
 * They do not change while panning, and they are never comparable between datasets.
 */
export class HeatLayer extends L.Layer {
  private canvas: HTMLCanvasElement | null = null;
  private frame = 0;
  private topLeft = L.latLng(0, 0);
  private points: HeatPoint[] = [];
  private style: HeatStyle | null = null;
  private stamp: HTMLCanvasElement | null = null;
  private colors: Uint8ClampedArray | null = null;
  private binned: { zoom: number; bins: HeatBin[]; peak: number } | null = null;

  constructor(pane: string) {
    super();
    // Unlike its subclasses, L.Layer does not store options passed to the constructor.
    L.setOptions(this, { pane });
  }

  setData(points: HeatPoint[]) {
    this.points = points;
    this.binned = null;
    this.schedule();
  }

  setStyle(style: HeatStyle) {
    this.style = style;
    this.stamp = createStamp(style.radius, style.blur);
    this.colors = createColorTable(style.palette);
    this.binned = null;
    this.schedule();
  }

  /** The canvas as currently drawn, for image export. */
  getImage(): { canvas: HTMLCanvasElement; opacity: number } | null {
    return this.canvas && this.style && { canvas: this.canvas, opacity: this.style.opacity };
  }

  onAdd(map: L.Map): this {
    this.canvas = L.DomUtil.create('canvas', 'leaflet-zoom-animated', this.getPane());
    map.on('moveend resize', this.draw, this);
    map.on('zoomanim', this.animateZoom, this);
    this.draw();
    return this;
  }

  onRemove(map: L.Map): this {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    map.off('moveend resize', this.draw, this);
    map.off('zoomanim', this.animateZoom, this);
    this.canvas?.remove();
    this.canvas = null;
    return this;
  }

  private schedule() {
    if (!this.canvas || this.frame) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      this.draw();
    });
  }

  private animateZoom(event: L.LeafletEvent) {
    const { zoom, center } = event as L.ZoomAnimEvent;
    if (!this.canvas) return;
    const offset = (this._map as AnimatedMap)._latLngToNewLayerPoint(this.topLeft, zoom, center);
    L.DomUtil.setTransform(this.canvas, offset, this._map.getZoomScale(zoom));
  }

  private draw() {
    const { canvas, style, stamp, colors } = this;
    if (!canvas || !style || !stamp || !colors) return;
    const map = this._map;
    const size = map.getSize();
    if (!size.x || !size.y) return; // The map is hidden; reading an empty canvas would throw.
    canvas.width = size.x;
    canvas.height = size.y;
    canvas.style.opacity = String(style.opacity);
    this.topLeft = map.containerPointToLatLng([0, 0]);
    L.DomUtil.setPosition(canvas, map.containerPointToLayerPoint([0, 0]));

    const zoom = map.getZoom();
    if (this.binned?.zoom !== zoom) {
      const projected = this.points.map(({ lat, lng, weight }) => {
        const { x, y } = map.project([lat, lng], zoom);
        return { x, y, weight };
      });
      this.binned = { zoom, ...binHeat(projected, Math.max(2, style.radius / 2)) };
    }
    const { bins, peak } = this.binned;
    if (!peak) return;

    const context = canvas.getContext('2d', { willReadFrequently: true })!;
    const origin = map.getPixelBounds().min!;
    const reach = style.radius + style.blur;
    for (const bin of bins) {
      const x = bin.x - origin.x;
      const y = bin.y - origin.y;
      if (x < -reach || y < -reach || x > size.x + reach || y > size.y + reach) continue;
      context.globalAlpha = Math.min(1, Math.max(0.04, (bin.weight / peak) * style.intensity));
      context.drawImage(stamp, Math.round(x - reach), Math.round(y - reach));
    }
    const image = context.getImageData(0, 0, size.x, size.y);
    const pixels = image.data;
    for (let i = 3; i < pixels.length; i += 4) {
      const alpha = pixels[i];
      if (!alpha) continue;
      const color = alpha * 4;
      pixels[i - 3] = colors[color];
      pixels[i - 2] = colors[color + 1];
      pixels[i - 1] = colors[color + 2];
    }
    context.putImageData(image, 0, 0);
  }
}
