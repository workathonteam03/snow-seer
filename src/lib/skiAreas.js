import { haversineKm } from './geo.js';
import { firstWebsite } from './resortLinks.js';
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
      return c.flatMap((polygon) => (Array.isArray(polygon) ? (openRing(polygon[0]) ?? []) : []));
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

/** The first non-empty English region of the places (OpenSkiMap `places[].localized.en.region`). */
function regionOf(places) {
  if (!Array.isArray(places)) return undefined;
  for (const place of places) {
    const region = place?.localized?.en?.region;
    if (typeof region === 'string' && region.trim()) return region.trim();
  }
  return undefined;
}

const sourceName = (n) => ({ display: n, original: null });

function liftCount(statistics) {
  const byType = statistics?.lifts?.byType;
  if (!byType || typeof byType !== 'object') return undefined;
  return Object.values(byType).reduce((sum, t) => sum + (Number.isFinite(t?.count) ? t.count : 0), 0);
}

/**
 * Number of downhill runs (the same definition as the profile's `runs`), so every view shows one count.
 * `undefined` when the run statistics are missing; `0` when there are statistics but no downhill runs.
 */
function runCount(statistics) {
  const byActivity = statistics?.runs?.byActivity;
  if (!byActivity || typeof byActivity !== 'object') return undefined;
  let sum = 0;
  for (const d of Object.values(byActivity.downhill?.byDifficulty ?? {})) {
    if (Number.isFinite(d?.count)) sum += d.count;
  }
  return sum;
}

/** Mid-mountain height in whole metres; `undefined` unless both ends are finite and `minM <= maxM`. */
export function midElevationM(minM, maxM) {
  if (!Number.isFinite(minM) || !Number.isFinite(maxM) || minM > maxM) return undefined;
  return Math.round((minM + maxM) / 2);
}

/**
 * One OpenSkiMap ski-area feature → `{id, name, lat, lon, country?, lifts?, runs?, elevationM?, website?, originalName?}`,
 * or `null` when it has no name/id/usable geometry, is abandoned/disused, or is nordic-only.
 * `nameOf(name, country, properties) → {display, original}` picks the display name (the default keeps
 * the source name); `originalName` is set only when `original` is a non-empty string. The rejection
 * rules always look at the source name.
 */
export function toSkiArea(feature, { nameOf = sourceName } = {}) {
  const props = feature?.properties;
  if (!props) return null;
  const id = props.id ?? feature.id;
  const name = typeof props.name === 'string' ? props.name.trim() : '';
  if ((typeof id !== 'string' && typeof id !== 'number') || id === '' || !name) return null;
  if (DEAD_STATUSES.has(props.status)) return null;
  if (isNordicOnly(props.activities)) return null;
  const centre = centroidOf(feature.geometry);
  if (!centre) return null;

  const country = countryOf(props.places);
  const { display, original } = nameOf(name, country, props);
  const area = { id: String(id), name: display, lat: round5(centre.lat), lon: round5(centre.lon) };
  if (country) area.country = country;
  const lifts = liftCount(props.statistics);
  if (lifts !== undefined) area.lifts = lifts;
  const runs = runCount(props.statistics);
  if (runs !== undefined) area.runs = runs;
  const elevationM =
    props.statistics && typeof props.statistics === 'object'
      ? midElevationM(...elevationRange(props.statistics))
      : undefined;
  if (elevationM !== undefined) area.elevationM = elevationM;
  const website = firstWebsite(props.websites);
  if (website !== undefined) area.website = website;
  if (typeof original === 'string' && original) area.originalName = original;
  return area;
}

/**
 * A GeoJSON FeatureCollection → usable ski areas, deduplicated by id (first wins), sorted by id.
 * `options` are passed to `toSkiArea` (`nameOf`).
 */
export function transformSkiAreas(geojson, options = {}) {
  const features = Array.isArray(geojson?.features) ? geojson.features : [];
  const byId = new Map();
  for (const feature of features) {
    const area = toSkiArea(feature, options);
    if (area && !byId.has(area.id)) byId.set(area.id, area);
  }
  return [...byId.values()].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

/** A copy of `area` without `website`, then with `website` (when set) just before `originalName`, else last. */
function withWebsiteField(area, website) {
  const { website: _previous, originalName, ...rest } = area;
  if (website !== undefined) rest.website = website;
  if ('originalName' in area) rest.originalName = originalName;
  return rest;
}

/**
 * Sets only the `website` field of existing records from a GeoJSON export; order and all other values stay.
 * The match follows `transformSkiAreas`: the first usable feature of an id wins. `unmatched` counts the
 * records without one.
 */
export function mergeWebsites(areas, geojson) {
  if (!Array.isArray(areas)) throw new TypeError('mergeWebsites: areas must be an array');
  const websites = new Map(transformSkiAreas(geojson).map((a) => [a.id, a.website]));
  let withWebsite = 0;
  let unmatched = 0;
  const merged = areas.map((area) => {
    const website = websites.get(area.id);
    if (!websites.has(area.id)) unmatched += 1;
    if (website !== undefined) withWebsite += 1;
    return withWebsiteField(area, website);
  });
  return { areas: merged, withWebsite, unmatched };
}

const round1 = (n) => Math.round(n * 10) / 10;

function isEmptyValue(v) {
  return v === undefined || v === null || (typeof v === 'object' && Object.keys(v).length === 0);
}

/** `obj` without undefined/null values and empty maps; `null` when nothing is left. */
function withoutEmpty(obj) {
  const out = {};
  for (const [key, value] of Object.entries(obj)) {
    if (!isEmptyValue(value)) out[key] = value;
  }
  return Object.keys(out).length > 0 ? out : null;
}

/** `{[key]: pick(entry)}` over a statistics map, keeping only positive finite results. */
function positiveMap(map, pick) {
  const out = {};
  if (!map || typeof map !== 'object') return out;
  for (const [key, entry] of Object.entries(map)) {
    const value = pick(entry);
    if (Number.isFinite(value) && value > 0) out[key] = value;
  }
  return out;
}

const finite = (n) => (Number.isFinite(n) ? n : undefined);

/**
 * `[minM, maxM]` in whole metres: top-level `statistics.min/maxElevation` when finite,
 * otherwise min/max over `statistics.runs` and `statistics.lifts`. Both undefined when min > max.
 */
function elevationRange(statistics) {
  const parts = [statistics.runs, statistics.lifts];
  const mins = parts.map((p) => finite(p?.minElevation)).filter((n) => n !== undefined);
  const maxs = parts.map((p) => finite(p?.maxElevation)).filter((n) => n !== undefined);
  const min = finite(statistics.minElevation) ?? (mins.length > 0 ? Math.min(...mins) : undefined);
  const max = finite(statistics.maxElevation) ?? (maxs.length > 0 ? Math.max(...maxs) : undefined);
  const minM = min === undefined ? undefined : Math.round(min);
  const maxM = max === undefined ? undefined : Math.round(max);
  if (minM !== undefined && maxM !== undefined && minM > maxM) return [undefined, undefined];
  return [minM, maxM];
}

/**
 * One OpenSkiMap ski-area feature → offline profile
 * `{region?, minElevationM?, maxElevationM?, runsKm?, runs?, lifts?}` (the English region of the
 * places; downhill runs only, keyed by OpenSkiMap difficulty; lifts by type). Empty values are
 * omitted; `null` when nothing is left or when `toSkiArea` rejects the feature. To add a field,
 * add one line to the object.
 */
export function toSkiAreaProfile(feature) {
  if (!toSkiArea(feature)) return null;
  const region = regionOf(feature.properties.places);
  const statistics = feature.properties.statistics;
  if (!statistics || typeof statistics !== 'object') return withoutEmpty({ region });
  const downhill = statistics.runs?.byActivity?.downhill?.byDifficulty;
  const [minElevationM, maxElevationM] = elevationRange(statistics);
  return withoutEmpty({
    region,
    minElevationM,
    maxElevationM,
    runsKm: positiveMap(downhill, (d) => (Number.isFinite(d?.lengthInKm) ? round1(d.lengthInKm) : undefined)),
    runs: positiveMap(downhill, (d) => d?.count),
    lifts: positiveMap(statistics.lifts?.byType, (t) => t?.count),
  });
}

/** A GeoJSON FeatureCollection → `{[id]: profile}`, deduplicated by id (first wins), keys in id order. */
export function transformSkiAreaProfiles(geojson) {
  const features = Array.isArray(geojson?.features) ? geojson.features : [];
  const byId = new Map();
  for (const feature of features) {
    const area = toSkiArea(feature);
    if (!area || byId.has(area.id)) continue;
    byId.set(area.id, toSkiAreaProfile(feature));
  }
  const out = {};
  for (const id of [...byId.keys()].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))) {
    if (byId.get(id)) out[id] = byId.get(id);
  }
  return out;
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
