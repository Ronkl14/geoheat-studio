// Generates public/basemap/land.json from Natural Earth 1:50m land (public domain).
// Only needed to update the outline:
//   npm install --no-save world-atlas@2 topojson-client@3 && node scripts/generate-land.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { feature } from 'topojson-client';

const require = createRequire(import.meta.url);
const topology = JSON.parse(readFileSync(require.resolve('world-atlas/land-50m.json'), 'utf8'));
const land = feature(topology, topology.objects.land);
const polygons = (land.features ?? [land]).flatMap(({ geometry }) =>
  geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates,
);

/** Makes longitudes continuous, so that a ring crossing 180° is not drawn across the whole map. */
function unwrap(ring) {
  let offset = 0;
  const points = ring.map(([lng, lat], i) => {
    if (i) {
      const step = lng - ring[i - 1][0];
      if (step > 180) offset -= 360;
      else if (step < -180) offset += 360;
    }
    return [lng + offset, lat];
  });
  // A ring around the pole (Antarctica) ends 360° away from its start: close it below the map.
  const [first, last] = [points[0], points[points.length - 1]];
  if (Math.abs(last[0] - first[0]) > 180) points.push([last[0], -90], [first[0], -90], first);
  return points;
}

function round(ring) {
  const points = ring.map((position) => position.map((n) => Number(n.toFixed(2))));
  return points.filter(([x, y], i) => !i || x !== points[i - 1][0] || y !== points[i - 1][1]);
}

const coordinates = polygons.flatMap((polygon) => {
  const rings = polygon.map((ring) => round(unwrap(ring))).filter((ring) => ring.length > 3);
  if (!rings.length) return [];
  const longitudes = rings[0].map(([lng]) => lng);
  const shift =
    Math.min(...longitudes) < -180.01 ? 360 : Math.max(...longitudes) > 180.01 ? -360 : 0;
  // What sticks out on one side is repeated on the other.
  return shift ? [rings, rings.map((r) => round(r.map(([x, y]) => [x + shift, y])))] : [rings];
});
writeFileSync(
  new URL('../public/basemap/land.json', import.meta.url),
  JSON.stringify({ type: 'MultiPolygon', coordinates }),
);
console.log(`${coordinates.length} polygons written`);
