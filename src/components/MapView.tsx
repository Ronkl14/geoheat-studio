import { useEffect, useImperativeHandle, useMemo, useRef, type Ref } from 'react';
import * as L from 'leaflet';
import { plural } from '../data/format';
import type { MappedPoint, RawRow } from '../data/types';
import { attributionText, basemaps, isMuted } from '../map/basemaps';
import { renderMapImage, type ImageOptions, type MarkerGlyph } from '../map/exportImage';
import { clusterLocations, groupLocations, isReady, type Cluster } from '../map/geometry';
import { HeatLayer } from '../map/HeatLayer';
import { OTHER_COLOR } from '../map/palettes';
import { createPopup } from '../map/popup';
import type { MapStyle } from '../map/style';

export type ViewBounds = { south: number; west: number; north: number; east: number };
export type MapHandle = {
  fit(): void;
  showRecord(point: MappedPoint): void;
  exportImage(
    details: Pick<ImageOptions, 'title' | 'subtitle' | 'legend' | 'categories'>,
  ): Promise<Blob>;
};
type Props = {
  ref: Ref<MapHandle>;
  points: MappedPoint[];
  rows: RawRow[];
  /** Columns that are not mapped to a concept but are useful in popups. */
  extraColumns: string[];
  valueLabel: string;
  colors: Map<string, string>;
  style: MapStyle;
  /** The view is fitted to the data when this changes, and not on every filter change. */
  fitKey: string;
  onViewChange: (bounds: ViewBounds) => void;
};

const CLUSTER_RADIUS = 44;
/** Above this many separate markers in view, they are grouped even when grouping is off. */
const MAX_MARKERS = 2500;
const CLUSTER_MAX_ZOOM = 17;

/** The base map is only a backdrop, so the data stays usable if it cannot be loaded. */
async function loadLand(signal: AbortSignal): Promise<GeoJSON.MultiPolygon | null> {
  try {
    const response = await fetch('/basemap/land.json', { signal });
    return response.ok ? ((await response.json()) as GeoJSON.MultiPolygon) : null;
  } catch {
    return null;
  }
}

export default function MapView({
  ref,
  points,
  rows,
  extraColumns,
  valueLabel,
  colors,
  style,
  fitKey,
  onViewChange,
}: Props) {
  const root = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const heatRef = useRef<HeatLayer | null>(null);
  const glyphs = useRef<MarkerGlyph[]>([]);
  const locations = useMemo(() => groupLocations(points), [points]);
  const { basemap, showHeat, showMarkers, cluster, weighted } = style;
  const { palette, radius, blur, intensity, opacity } = style;

  useEffect(() => {
    const map = L.map(root.current!, {
      zoomControl: false,
      minZoom: 2,
      worldCopyJump: true,
    }).setView([25, 10], 2);
    mapRef.current = map;
    L.control.zoom({ position: 'bottomright' }).addTo(map);
    L.control.scale({ position: 'bottomright', imperial: false }).addTo(map);
    const heatPane = map.createPane('heat');
    heatPane.style.zIndex = '350';
    heatPane.style.pointerEvents = 'none';
    heatRef.current = new HeatLayer('heat');

    // The map must be told when panels open or close around it.
    const observer = new ResizeObserver(() => map.invalidateSize({ animate: false }));
    observer.observe(root.current!);
    return () => {
      observer.disconnect();
      map.remove();
      mapRef.current = null;
      heatRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const { url, attribution } = basemaps[basemap];
    if (!map) return;
    if (url) {
      // CORS mode is what allows the tiles to be included in an exported image.
      const layer = L.tileLayer(url, { attribution, maxZoom: 19, crossOrigin: 'anonymous' });
      layer.addTo(map);
      return () => {
        layer.remove();
      };
    }
    let layer: L.GeoJSON | null = null;
    const renderer = L.canvas({ pane: 'tilePane', padding: 0.5 });
    const request = new AbortController();
    void loadLand(request.signal).then((land) => {
      if (!land || request.signal.aborted) return;
      layer = L.geoJSON(land, {
        attribution,
        interactive: false,
        style: { renderer, weight: 1, color: '#a9b4b9', fillColor: '#fafbfa', fillOpacity: 1 },
      }).addTo(map);
    });
    return () => {
      request.abort();
      layer?.remove();
      renderer.remove();
    };
  }, [basemap]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const report = () => {
      const bounds = map.getBounds();
      onViewChange({
        south: bounds.getSouth(),
        west: bounds.getWest(),
        north: bounds.getNorth(),
        east: bounds.getEast(),
      });
    };
    map.on('moveend', report);
    return () => {
      map.off('moveend', report);
    };
  }, [onViewChange]);

  useEffect(() => {
    heatRef.current?.setData(
      points
        .filter(isReady)
        .map(({ lat, lng, value }) => ({ lat, lng, weight: weighted ? (value ?? 0) : 1 })),
    );
  }, [points, weighted]);

  useEffect(() => {
    heatRef.current?.setStyle({ palette, radius, blur, intensity, opacity });
  }, [palette, radius, blur, intensity, opacity]);

  useEffect(() => {
    if (!mapRef.current || !heatRef.current || !showHeat) return;
    const layer = heatRef.current.addTo(mapRef.current);
    return () => {
      layer.remove();
    };
  }, [showHeat]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !showMarkers) return;
    const group = L.layerGroup().addTo(map);
    const renderer = L.canvas({ padding: 0.3 });
    let clusters: Cluster[] = [];
    let clusteredAt = '';

    const draw = () => {
      const zoom = map.getZoom();
      const view = map.getBounds().pad(0.2);
      const crowded = () => {
        let visible = 0;
        for (const { lat, lng } of locations)
          if (view.contains([lat, lng]) && ++visible > MAX_MARKERS) return true;
        return false;
      };
      const grouped = zoom <= CLUSTER_MAX_ZOOM && (cluster || crowded());
      if (clusteredAt !== `${zoom}|${grouped}`) {
        clusteredAt = `${zoom}|${grouped}`;
        const project = (lat: number, lng: number) => map.project([lat, lng], zoom);
        clusters = clusterLocations(locations, project, grouped ? CLUSTER_RADIUS : 0);
      }
      group.clearLayers();
      glyphs.current = [];
      for (const item of clusters) {
        const single = item.locations.length === 1 ? item.locations[0] : null;
        const position = single
          ? L.latLng(single.lat, single.lng)
          : map.unproject([item.x, item.y], zoom);
        if (!view.contains(position)) continue;
        if (single) {
          const categories = new Set(single.points.map((point) => point.category));
          const color =
            categories.size === 1
              ? (colors.get(single.points[0].category) ?? OTHER_COLOR)
              : OTHER_COLOR;
          const size = 5 + Math.min(4, Math.log2(item.count));
          glyphs.current.push({ ...position, count: item.count, radius: size, color });
          L.circleMarker(position, {
            renderer,
            radius: size,
            weight: 1.5,
            color: '#ffffff',
            fillColor: color,
            fillOpacity: 0.95,
          })
            // Not bound to the marker: markers are redrawn on every move, which would close it.
            .on('click', () =>
              map.openPopup(createPopup(single.points, rows, valueLabel, extraColumns), position),
            )
            .addTo(group);
        } else {
          const size = item.count < 10 ? 28 : item.count < 100 ? 34 : item.count < 1000 ? 42 : 50;
          glyphs.current.push({
            ...position,
            count: item.count,
            radius: size / 2,
            color: '#22313d',
          });
          const zoomIn = () =>
            map.fitBounds(L.latLngBounds(item.locations.map((l) => [l.lat, l.lng])).pad(0.2), {
              maxZoom: CLUSTER_MAX_ZOOM + 1,
            });
          L.marker(position, {
            title: `${plural(item.count, 'record')}, zoom in`,
            alt: `${plural(item.count, 'record')}, zoom in`,
            icon: L.divIcon({
              className: 'cluster',
              html: String(item.count),
              iconSize: [size, size],
            }),
          })
            .on('click', zoomIn)
            .on('keypress', (event) => {
              if ((event as L.LeafletKeyboardEvent).originalEvent.key === 'Enter') zoomIn();
            })
            .addTo(group);
        }
      }
    };
    draw();
    map.on('moveend', draw);
    return () => {
      map.off('moveend', draw);
      map.closePopup();
      group.remove();
      renderer.remove();
      glyphs.current = [];
    };
  }, [locations, rows, extraColumns, valueLabel, colors, showMarkers, cluster]);

  const fitToData = () => {
    if (!mapRef.current || !locations.length) return;
    const bounds = L.latLngBounds(locations.map(({ lat, lng }) => [lat, lng]));
    const map = mapRef.current;
    // Leave room for the legend, unless that would cost a whole zoom level.
    const besideLegend = L.point(215 + 40, 56 + 36);
    const roomy =
      map.getSize().x > 640 &&
      map.getBoundsZoom(bounds, false, besideLegend) === map.getBoundsZoom(bounds);
    map.fitBounds(bounds, {
      maxZoom: 12,
      animate: false,
      paddingTopLeft: [roomy ? 215 : 20, roomy ? 56 : 44],
      paddingBottomRight: [roomy ? 40 : 20, roomy ? 36 : 20],
    });
  };
  const latestFit = useRef(fitToData);
  useEffect(() => {
    latestFit.current = fitToData;
  });
  useEffect(() => latestFit.current(), [fitKey]);

  useImperativeHandle(ref, () => ({
    fit: fitToData,
    showRecord(point) {
      const map = mapRef.current;
      if (!map || !isReady(point)) return;
      map.setView([point.lat, point.lng], Math.max(map.getZoom(), 9), { animate: false });
      map.openPopup(createPopup([point], rows, valueLabel, extraColumns), [point.lat, point.lng]);
    },
    exportImage: (details) =>
      renderMapImage({
        ...details,
        map: mapRef.current!,
        heat: showHeat ? (heatRef.current?.getImage() ?? null) : null,
        glyphs: glyphs.current,
        muted: isMuted(basemap),
        attribution: attributionText(basemap),
      }),
  }));

  // Leaflet adds its own classes to the inner element, so React must never change that className.
  return (
    <div className={isMuted(basemap) ? 'map-frame muted-tiles' : 'map-frame'}>
      <div
        ref={root}
        className="map"
        role="region"
        aria-label="Map of the imported data. Use arrow keys to pan and plus or minus to zoom."
      />
    </div>
  );
}
