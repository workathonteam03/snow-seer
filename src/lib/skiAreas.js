import { haversineKm } from './geo.js';
import { SEARCH_RADII_M, SEARCH_RADIUS_M } from '../config.js';

const DEAD_STATUSES = new Set(['abandoned', 'disused']);

/** Rounds to 5 decimals (~1 m), which keeps the bundled JSON compact. */
export function round5(n) {
  return Math.round(n * 1e5) / 1e5;
}

function isPosition(p) {
  return Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]);
}

/** A ring's vertices without the closing vertex that repeats the first one. */
function openRing(ring) {
  if (!Array.isArray(ring) || ring.length < 2) return ring;
  const first = ring[0];
  const last = ring[ring.length - 1];
  const closed = isPosition(first) && isPosition(last) && first[0] === last[0] && first[1] === last[1];
  return closed ? ring.slice(0, -1) : ring;
}

function verticesOf(geometry) {
  const c = geometry.coordinates;
  if (!Array.isArray(c)) return null;
  switch (geometry.type) {
    case 'LineString':
      return c;
    case 'MultiLineString':
      return c.flat();
    case 'Polygon':
      return openRing(c[0]);
    case 'MultiPolygon':
      return c.flatMap((polygon) => (Array.isArray(polygon) ? openRing(polygon[0]) ?? [] : []));
    default:
      return null;
  }
}

/**
 * `{lat, lon}` of a GeoJSON geometry: a Point as is, otherwise the mean of its
 * vertices (outer rings only for polygons). `null` when the geometry is unusable.
 */
export function centroidOf(geometry) {
  if (!geometry || typeof geometry !== 'object') return null;
  if (geometry.type === 'Point') {
    return isPosition(geometry.coordinates) ? { lat: geometry.coordinates[1], lon: geometry.coordinates[0] } : null;
  }
  const vertices = verticesOf(geometry);
  if (!Array.isArray(vertices) || vertices.length === 0 || !vertices.every(isPosition)) return null;
  let lon = 0;
  let lat = 0;
  for (const [x, y] of vertices) {
    lon += x;
    lat += y;
  }
  return { lat: lat / vertices.length, lon: lon / vertices.length };
}

function isNordicOnly(activities) {
  return Array.isArray(activities) && activities.length > 0 && activities.every((a) => a === 'nordic');
}

function countryOf(places) {
  if (!Array.isArray(places)) return undefined;
  const code = places.find((p) => typeof p?.iso3166_1Alpha2 === 'string' && p.iso3166_1Alpha2)?.iso3166_1Alpha2;
  return code || undefined;
}

function liftCount(statistics) {
  const byType = statistics?.lifts?.byType;
  if (!byType || typeof byType !== 'object') return undefined;
  return Object.values(byType).reduce((sum, t) => sum + (Number.isFinite(t?.count) ? t.count : 0), 0);
}

function runCount(statistics) {
  const byActivity = statistics?.runs?.byActivity;
  if (!byActivity || typeof byActivity !== 'object') return undefined;
  let sum = 0;
  for (const activity of Object.values(byActivity)) {
    for (const d of Object.values(activity?.byDifficulty ?? {})) {
      if (Number.isFinite(d?.count)) sum += d.count;
    }
  }
  return sum;
}

/**
 * One OpenSkiMap ski-area feature → `{id, name, lat, lon, country?, lifts?, runs?}`,
 * or `null` when it has no name/id/usable geometry, is abandoned/disused, or is nordic-only.
 */
export function toSkiArea(feature) {
  const props = feature?.properties;
  if (!props) return null;
  const id = props.id ?? feature.id;
  const name = typeof props.name === 'string' ? props.name.trim() : '';
  if ((typeof id !== 'string' && typeof id !== 'number') || id === '' || !name) return null;
  if (DEAD_STATUSES.has(props.status)) return null;
  if (isNordicOnly(props.activities)) return null;
  const centre = centroidOf(feature.geometry);
  if (!centre) return null;

  const area = { id: String(id), name, lat: round5(centre.lat), lon: round5(centre.lon) };
  const country = countryOf(props.places);
  if (country) area.country = country;
  const lifts = liftCount(props.statistics);
  if (lifts !== undefined) area.lifts = lifts;
  const runs = runCount(props.statistics);
  if (runs !== undefined) area.runs = runs;
  return area;
}

/** A GeoJSON FeatureCollection → usable ski areas, deduplicated by id (first wins), sorted by id. */
export function transformSkiAreas(geojson) {
  const features = Array.isArray(geojson?.features) ? geojson.features : [];
  const byId = new Map();
  for (const feature of features) {
    const area = toSkiArea(feature);
    if (area && !byId.has(area.id)) byId.set(area.id, area);
  }
  return [...byId.values()].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

/**
 * Ski areas within `radiusM` metres of `origin`, as resorts tagged `source: 'openskimap'`
 * with `distanceKm`, nearest first (ties by name). No cap: callers rank and limit.
 */
export function skiAreasWithin(areas, origin, radiusM = SEARCH_RADIUS_M) {
  const maxKm = radiusM / 1000;
  const out = [];
  for (const area of areas) {
    const distanceKm = haversineKm(origin, area);
    if (distanceKm <= maxKm) out.push({ ...area, source: 'openskimap', distanceKm });
  }
  return out.sort((a, b) => a.distanceKm - b.distanceKm || a.name.localeCompare(b.name));
}

/**
 * Ski areas of the smallest radius in `radiiM` (ascending) that holds at least one area:
 * `{radiusM, areas}`, nearest first, uncapped. `{radiusM: last radius, areas: []}` when none.
 */
export function nearestSkiAreas(areas, origin, radiiM = SEARCH_RADII_M) {
  const all = skiAreasWithin(areas, origin, Math.max(...radiiM));
  for (const radiusM of radiiM) {
    const maxKm = radiusM / 1000;
    const hits = all.filter((a) => a.distanceKm <= maxKm);
    if (hits.length > 0) return { radiusM, areas: hits };
  }
  return { radiusM: radiiM[radiiM.length - 1], areas: [] };
}
