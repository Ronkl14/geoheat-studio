import type { MappedPoint } from '../data/types.ts';

export type Pixel = { x: number; y: number };
export type Project = (lat: number, lng: number) => Pixel;
export type ReadyPoint = MappedPoint & { lat: number; lng: number };
export type Location = { lat: number; lng: number; points: ReadyPoint[] };

export function isReady(point: MappedPoint): point is ReadyPoint {
  return point.status === 'ready' && point.lat !== null && point.lng !== null;
}

/** Records at identical coordinates share one marker; otherwise only the top one is reachable. */
export function groupLocations(points: MappedPoint[]): Location[] {
  const groups = new Map<string, Location>();
  for (const point of points) {
    if (!isReady(point)) continue;
    const key = `${point.lat},${point.lng}`;
    const group = groups.get(key);
    if (group) group.points.push(point);
    else groups.set(key, { lat: point.lat, lng: point.lng, points: [point] });
  }
  return [...groups.values()];
}

export type Cluster = { x: number; y: number; count: number; locations: Location[] };

/**
 * Greedy clustering in screen space: a location joins the nearest cluster whose first member is
 * within `radius` pixels. A grid of that cell size limits the search to neighboring cells.
 */
export function clusterLocations(
  locations: Location[],
  project: Project,
  radius: number,
): Cluster[] {
  type Seeded = Cluster & { seedX: number; seedY: number };
  const clusters: Seeded[] = [];
  const grid = new Map<string, Seeded[]>();
  for (const location of locations) {
    const { x, y } = project(location.lat, location.lng);
    const column = Math.floor(x / radius);
    const row = Math.floor(y / radius);
    let nearest: Seeded | undefined;
    let best = radius * radius;
    if (radius > 0)
      for (let dx = -1; dx <= 1; dx++)
        for (let dy = -1; dy <= 1; dy++)
          for (const cluster of grid.get(`${column + dx},${row + dy}`) ?? []) {
            const distance = (cluster.seedX - x) ** 2 + (cluster.seedY - y) ** 2;
            if (distance < best) {
              best = distance;
              nearest = cluster;
            }
          }
    const size = location.points.length;
    if (nearest) {
      const total = nearest.count + size;
      nearest.x += ((x - nearest.x) * size) / total;
      nearest.y += ((y - nearest.y) * size) / total;
      nearest.count = total;
      nearest.locations.push(location);
    } else {
      const cluster = { x, y, seedX: x, seedY: y, count: size, locations: [location] };
      clusters.push(cluster);
      const key = `${column},${row}`;
      const cell = grid.get(key);
      if (cell) cell.push(cluster);
      else grid.set(key, [cluster]);
    }
  }
  return clusters;
}

export type HeatBin = { x: number; y: number; weight: number };

/**
 * Sums weights into square cells and reports the heaviest one. Scaling colors by that peak keeps
 * the heatmap readable at every zoom level and for any range of values.
 */
export function binHeat(
  points: { x: number; y: number; weight: number }[],
  cell: number,
): { bins: HeatBin[]; peak: number } {
  const bins = new Map<string, HeatBin>();
  let peak = 0;
  for (const { x, y, weight } of points) {
    if (!(weight > 0)) continue;
    const key = `${Math.floor(x / cell)},${Math.floor(y / cell)}`;
    const bin = bins.get(key);
    if (bin) {
      const total = bin.weight + weight;
      bin.x += ((x - bin.x) * weight) / total;
      bin.y += ((y - bin.y) * weight) / total;
      bin.weight = total;
      peak = Math.max(peak, total);
    } else {
      bins.set(key, { x, y, weight });
      peak = Math.max(peak, weight);
    }
  }
  return { bins: [...bins.values()], peak };
}
