import { NEAREST_KEPT, RESORT_LIMIT, SAME_NAME_AREA_KM, SEARCH_RADIUS_M } from '../config.js';
import { haversineKm } from './geo.js';
import { SIZE_EXCLUDED_IDS } from './sizeExcluded.js';

export class OverpassParseError extends Error {
  constructor(message) {
    super(message);
    this.name = 'OverpassParseError';
  }
}

/** The spec's Overpass template with the coordinates and radius substituted. */
export function buildOverpassQuery(lat, lon, radiusM = SEARCH_RADIUS_M) {
  return [
    '[out:json][timeout:25];',
    '(',
    `  node["sport"="skiing"](around:${radiusM}, ${lat}, ${lon});`,
    `  way["sport"="skiing"](around:${radiusM}, ${lat}, ${lon});`,
    ');',
    'out center;',
  ].join('\n');
}

function coordsOf(el) {
  if (el.type === 'node') return { lat: el.lat, lon: el.lon };
  if (el.type === 'way') return { lat: el.center?.lat, lon: el.center?.lon };
  return null;
}

/** Named nodes and ways (center) from an Overpass response, deduplicated by type/id. */
export function parseOverpass(json) {
  if (!json || typeof json !== 'object' || !Array.isArray(json.elements)) {
    throw new OverpassParseError('Overpass response has no elements array');
  }
  // Overpass sends `remark` only for runtime errors and timeouts: the element list is unreliable then.
  if (typeof json.remark === 'string' && json.remark.trim() !== '') {
    throw new OverpassParseError(`Overpass remark: ${json.remark}`);
  }
  const seen = new Set();
  const out = [];
  for (const el of json.elements) {
    if (!el || (el.type !== 'node' && el.type !== 'way')) continue;
    const name = typeof el.tags?.name === 'string' ? el.tags.name.trim() : '';
    if (!name) continue;
    const { lat, lon } = coordsOf(el);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    const key = `${el.type}/${el.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ id: `osm-${el.type}-${el.id}`, name, lat, lon, source: 'osm' });
  }
  return out;
}

const normalizeName = (name) => name.toLowerCase().trim().replace(/\s+/g, ' ');

const byDistance = (a, b) => a.distanceKm - b.distanceKm || a.name.localeCompare(b.name, 'en');

const MISSING_SIZE = -1;
const sizeOf = (resort) => (Number.isFinite(resort.lifts) ? resort.lifts : MISSING_SIZE);

/**
 * One resort per name with `distanceKm`, nearest first (ties by name). The nearest entry of a name stands for it,
 * unless a same-named one within `sameAreaKm` of it has more lifts.
 */
export function dedupeResorts(resorts, origin, { sameAreaKm = SAME_NAME_AREA_KM } = {}) {
  const nearestFirst = resorts.map((r) => ({ ...r, distanceKm: haversineKm(origin, r) })).sort(byDistance);
  const byName = new Map();
  for (const resort of nearestFirst) {
    const key = normalizeName(resort.name);
    const entry = byName.get(key);
    if (!entry) {
      byName.set(key, { nearest: resort, kept: resort });
    } else if (sizeOf(resort) > sizeOf(entry.kept) && haversineKm(entry.nearest, resort) <= sameAreaKm) {
      entry.kept = resort;
    }
  }
  return [...byName.values()].map(({ kept }) => kept).sort(byDistance);
}

/**
 * The listed resorts of a `dedupeResorts` result, nearest first: all when at most `limit`, else the `nearestKept`
 * nearest plus the largest (most lifts) of the rest. `excludedIds` never count as large.
 */
export function pickResorts(
  unique,
  { limit = RESORT_LIMIT, nearestKept = NEAREST_KEPT, excludedIds = SIZE_EXCLUDED_IDS } = {},
) {
  if (unique.length <= limit) return [...unique];
  const sizeKey = (resort) => (excludedIds.has(resort.id) ? MISSING_SIZE : sizeOf(resort));
  const largest = unique
    .slice(nearestKept)
    .sort((a, b) => sizeKey(b) - sizeKey(a) || byDistance(a, b))
    .slice(0, limit - nearestKept);
  return [...unique.slice(0, nearestKept), ...largest].sort(byDistance);
}

/** The nearest `limit` resorts after `dedupeResorts`. */
export function rankResorts(resorts, origin, limit = RESORT_LIMIT) {
  return dedupeResorts(resorts, origin).slice(0, limit);
}
