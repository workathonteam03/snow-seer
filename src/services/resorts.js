import { MOCK_RESORT_COUNT, RESORT_LIMIT, SEARCH_RADIUS_M } from '../config.js';
import { MOCK_RESORTS } from '../data/mockResorts.js';
import { fetchOverpassResorts } from '../api/overpass.js';
import { ApiError, describeError, isAborted } from '../api/http.js';
import { rankResorts } from '../lib/osm.js';
import { skiAreasWithin } from '../lib/skiAreas.js';

const RADIUS_KM = SEARCH_RADIUS_M / 1000;

/**
 * A loader that imports the dataset module once and caches the promise. A rejected
 * import (offline, stale chunk hash) is dropped from the cache so the next search retries.
 */
export function createSkiAreasLoader(importModule) {
  let cache;
  return () =>
    (cache ??= importModule().then(
      (m) => m.default,
      (err) => {
        cache = undefined;
        throw err;
      },
    ));
}

/** The bundled OpenSkiMap dataset, imported lazily (own chunk). */
const loadSkiAreasDefault = createSkiAreasLoader(() => import('../data/skiAreas.json'));

const sampleResult = (origin, message) => ({
  resorts: rankResorts(MOCK_RESORTS, origin, MOCK_RESORT_COUNT),
  source: 'sample',
  notice: { kind: 'warning', message },
});

const throwIfAborted = (signal) => {
  if (signal?.aborted) throw new ApiError('aborted', 'Request aborted');
};

async function nearbySkiAreas(origin, loadSkiAreas) {
  let areas;
  try {
    areas = await loadSkiAreas();
  } catch (err) {
    console.warn('OpenSkiMap dataset unavailable, falling back to Overpass.', err);
    return [];
  }
  return Array.isArray(areas) ? skiAreasWithin(areas, origin, SEARCH_RADIUS_M) : [];
}

/**
 * Nearby resorts: the bundled OpenSkiMap dataset first (no network), then the Overpass
 * mirrors, then the 5 sample resorts with a notice. An abort is rethrown so the newer
 * location wins.
 */
export async function loadResorts(origin, { fetchImpl, signal, loadSkiAreas = loadSkiAreasDefault } = {}) {
  const near = await nearbySkiAreas(origin, loadSkiAreas);
  throwIfAborted(signal);
  if (near.length > 0) {
    return { resorts: rankResorts(near, origin, RESORT_LIMIT), source: 'openskimap', notice: null };
  }

  let found;
  try {
    found = await fetchOverpassResorts(origin.lat, origin.lon, { fetchImpl, signal });
  } catch (err) {
    if (isAborted(err)) throw err;
    return sampleResult(
      origin,
      `No ski resorts found within ${RADIUS_KM} km (live OpenStreetMap lookup: ${describeError(err)}). Showing ${MOCK_RESORT_COUNT} sample resorts instead.`,
    );
  }
  if (found.length === 0) {
    return sampleResult(origin, `No named ski resorts found within ${RADIUS_KM} km. Showing ${MOCK_RESORT_COUNT} sample resorts instead.`);
  }
  return { resorts: rankResorts(found, origin, RESORT_LIMIT), source: 'overpass', notice: null };
}
