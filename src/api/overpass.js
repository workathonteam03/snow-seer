import { OVERPASS_TIMEOUT_MS, OVERPASS_URLS, SEARCH_RADIUS_M } from '../config.js';
import { fetchJson, isAborted } from './http.js';
import { buildOverpassQuery, parseOverpass } from '../lib/osm.js';

/**
 * Named ski features within `radiusM` metres. Tries each mirror in order (one POST each,
 * `timeoutMs` per mirror); the first answer that parses wins, an empty list included.
 * A non-JSON content type or a `remark` (runtime error) counts as a failed mirror.
 * An abort is rethrown at once; when every mirror fails, the last error is thrown.
 */
export async function fetchOverpassResorts(
  lat,
  lon,
  { fetchImpl, signal, timeoutMs = OVERPASS_TIMEOUT_MS, urls = OVERPASS_URLS, radiusM = SEARCH_RADIUS_M } = {},
) {
  const body = `data=${encodeURIComponent(buildOverpassQuery(lat, lon, radiusM))}`;
  let lastError;
  for (const url of urls) {
    try {
      const json = await fetchJson(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body,
        timeoutMs,
        signal,
        fetchImpl,
        requireJson: true,
      });
      return parseOverpass(json);
    } catch (err) {
      if (isAborted(err)) throw err;
      lastError = err;
    }
  }
  throw lastError;
}
