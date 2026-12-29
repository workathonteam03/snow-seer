import { RESORT_LIMIT, SEARCH_RADII_M } from '../config.js';
import { fetchOverpassResorts } from '../api/overpass.js';
import { ApiError, describeError, isAborted } from '../api/http.js';
import { dedupeResorts, pickResorts, rankResorts } from '../lib/osm.js';
import { RADIUS_STEPS_KM, radiusSteps, readRadius } from '../lib/radius.js';
import { nearestSkiAreas, skiAreasWithin } from '../lib/skiAreas.js';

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

const FAR_M = SEARCH_RADII_M[SEARCH_RADII_M.length - 1];

function overpassSteps(hits, origin, startM, radiusM) {
  const foundInLastRing = rankResorts(hits, origin, Infinity).length;
  return RADIUS_STEPS_KM.map((radiusKm) => {
    const ringM = radiusKm * 1000;
    if (ringM < startM || ringM > radiusM) return { radiusKm, found: null, shown: null, listKey: null };
    const found = ringM === radiusM ? foundInLastRing : 0;
    return { radiusKm, found, shown: Math.min(found, RESORT_LIMIT), listKey: null };
  });
}

/** Coverage of a failed load: the start radius, with unknown counts, so another radius can be chosen. */
export const failedCoverage = (requestedKm) => ({
  source: null,
  requestedKm,
  radiusKm: requestedKm ?? RADIUS_STEPS_KM[0],
  steps: RADIUS_STEPS_KM.map((radiusKm) => ({ radiusKm, found: null, shown: null, listKey: null })),
});

const chooseFromDataset = (hits, origin) => pickResorts(dedupeResorts(hits, origin));
const chooseFromOverpass = (hits, origin) => rankResorts(hits, origin, RESORT_LIMIT);

/** The resorts `choose` lists and their notice: info with the real nearest distance when the search had to widen. */
function listed(hits, origin, startM, radiusM, choose) {
  if (hits.length === 0)
    return {
      resorts: [],
      notice: { kind: 'warning', message: `No ski resorts found within ${FAR_M / 1000} km.` },
    };
  const resorts = choose(hits, origin);
  const closestKm = Math.round(Math.min(...resorts.map((r) => r.distanceKm)));
  const notice =
    radiusM > startM
      ? {
          kind: 'info',
          message: `No resorts within ${startM / 1000} km. Searching within ${radiusM / 1000} km instead (closest: ${closestKm} km).`,
        }
      : null;
  return { resorts, notice };
}

/**
 * Nearby resorts, never sample data. The bundled OpenSkiMap dataset is searched in widening
 * rings (`SEARCH_RADII_M`, from `radiusKm` when it is one of the steps) and stops at the first ring
 * with a resort; a loaded dataset never triggers a network call. Only when it fails to load or is
 * empty are the Overpass mirrors asked, ring by ring; a ring where every mirror fails ends the search
 * with an error notice, no resorts and `source` null. An abort is rethrown so the newer location wins.
 * `coverage` has the requested and the effective radius and the counts per step; after a failed search it
 * has the start radius and null (unknown) counts.
 */
export async function loadResorts(
  origin,
  { fetchImpl, signal, loadSkiAreas = loadBundledSkiAreas, radiusKm = null } = {},
) {
  const requestedKm = readRadius(radiusKm);
  const startM = (requestedKm ?? RADIUS_STEPS_KM[0]) * 1000;
  const rings = SEARCH_RADII_M.filter((m) => m >= startM);
  const result = (source, hits, radiusM, steps, choose) => ({
    ...listed(hits, origin, startM, radiusM, choose),
    source,
    coverage: { source, requestedKm, radiusKm: radiusM / 1000, steps },
  });

  const areas = await availableSkiAreas(loadSkiAreas);
  throwIfAborted(signal);
  if (areas) {
    const { radiusM, areas: hits } = nearestSkiAreas(areas, origin, rings);
    const steps = radiusSteps(skiAreasWithin(areas, origin, FAR_M), origin);
    return result('openskimap', hits, radiusM, steps, chooseFromDataset);
  }

  let hits = [];
  let radiusM;
  for (radiusM of rings) {
    throwIfAborted(signal);
    try {
      hits = await fetchOverpassResorts(origin.lat, origin.lon, { fetchImpl, signal, radiusM });
    } catch (err) {
      if (isAborted(err)) throw err;
      return {
        resorts: [],
        source: null,
        coverage: failedCoverage(requestedKm),
        notice: {
          kind: 'error',
          message: `Could not load ski resorts: the bundled resort data is unavailable and the live OpenStreetMap lookup failed (${describeError(err)}).`,
        },
      };
    }
    if (hits.length > 0) break;
  }
  return result('overpass', hits, radiusM, overpassSteps(hits, origin, startM, radiusM), chooseFromOverpass);
}
