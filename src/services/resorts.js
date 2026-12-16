import { RESORT_LIMIT, SEARCH_RADII_M, SEARCH_RADIUS_M } from '../config.js';
import { fetchOverpassResorts } from '../api/overpass.js';
import { ApiError, describeError, isAborted } from '../api/http.js';
import { rankResorts } from '../lib/osm.js';
import { nearestSkiAreas } from '../lib/skiAreas.js';

const NEAR_KM = SEARCH_RADIUS_M / 1000;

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
export const loadBundledSkiAreas = createSkiAreasLoader(() => import('../data/skiAreas.json'));

const throwIfAborted = (signal) => {
  if (signal?.aborted) throw new ApiError('aborted', 'Request aborted');
};

/** The bundled areas, or null when the dataset cannot load or is empty. */
async function availableSkiAreas(loadSkiAreas) {
  let areas;
  try {
    areas = await loadSkiAreas();
  } catch (err) {
    console.warn('OpenSkiMap dataset unavailable, falling back to Overpass.', err);
    return null;
  }
  return Array.isArray(areas) && areas.length > 0 ? areas : null;
}

const FAR_KM = SEARCH_RADII_M[SEARCH_RADII_M.length - 1] / 1000;

/** Ranked, capped result; an info notice with the real nearest distance when beyond the near radius. */
function found(hits, origin, source, radiusM) {
  if (hits.length === 0)
    return { resorts: [], source, notice: { kind: 'warning', message: `No ski resorts found within ${FAR_KM} km.` } };
  const resorts = rankResorts(hits, origin, RESORT_LIMIT);
  const notice =
    radiusM > SEARCH_RADIUS_M
      ? {
          kind: 'info',
          message: `No resorts within ${NEAR_KM} km. Showing the nearest ones (closest: ${Math.round(resorts[0].distanceKm)} km).`,
        }
      : null;
  return { resorts, source, notice };
}

/**
 * Nearby resorts, never sample data. The bundled OpenSkiMap dataset is searched in widening
 * rings (`SEARCH_RADII_M`) and stops at the first ring with a resort; a loaded dataset never
 * triggers a network call. Only when it fails to load or is empty are the Overpass mirrors
 * asked, ring by ring; a ring where every mirror fails ends the search with an error notice
 * and no resorts (`source: null`). An abort is rethrown so the newer location wins.
 */
export async function loadResorts(origin, { fetchImpl, signal, loadSkiAreas = loadBundledSkiAreas } = {}) {
  const areas = await availableSkiAreas(loadSkiAreas);
  throwIfAborted(signal);
  if (areas) {
    const { radiusM, areas: hits } = nearestSkiAreas(areas, origin);
    return found(hits, origin, 'openskimap', radiusM);
  }

  let hits = [];
  let radiusM;
  for (radiusM of SEARCH_RADII_M) {
    throwIfAborted(signal);
    try {
      hits = await fetchOverpassResorts(origin.lat, origin.lon, { fetchImpl, signal, radiusM });
    } catch (err) {
      if (isAborted(err)) throw err;
      return {
        resorts: [],
        source: null,
        notice: {
          kind: 'error',
          message: `Could not load ski resorts: the bundled resort data is unavailable and the live OpenStreetMap lookup failed (${describeError(err)}).`,
        },
      };
    }
    if (hits.length > 0) break;
  }
  return found(hits, origin, 'overpass', radiusM);
}
