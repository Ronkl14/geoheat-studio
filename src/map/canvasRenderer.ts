import * as L from 'leaflet';

type Internals = { _ctx?: CanvasRenderingContext2D; _redraw(): void };
const original = (L.Canvas.prototype as unknown as Internals)._redraw;

/**
 * Leaflet 1.9 can lose track of a queued redraw when the map moves, and then runs it after the
 * canvas was removed, which throws. This renderer ignores such a late redraw.
 */
const SafeCanvas = L.Canvas.extend({
  _redraw(this: Internals) {
    if (this._ctx) original.call(this);
  },
}) as unknown as new (options: L.RendererOptions) => L.Canvas;

export function createCanvasRenderer(options: L.RendererOptions): L.Canvas {
  return new SafeCanvas(options);
}
