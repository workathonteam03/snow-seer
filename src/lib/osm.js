import { RESORT_LIMIT, SEARCH_RADIUS_M } from '../config.js';
import { haversineKm } from './geo.js';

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

/** Add distance, sort ascending (ties by name), keep the nearest of each name, cap at `limit`. */
export function rankResorts(resorts, origin, limit = RESORT_LIMIT) {
  const withDistance = resorts
    .map((r) => ({ ...r, distanceKm: haversineKm(origin, r) }))
    .sort((a, b) => a.distanceKm - b.distanceKm || a.name.localeCompare(b.name, 'en'));
  const names = new Set();
  const out = [];
  for (const r of withDistance) {
    const key = normalizeName(r.name);
    if (names.has(key)) continue;
    names.add(key);
    out.push(r);
    if (out.length >= limit) break;
  }
  return out;
}
