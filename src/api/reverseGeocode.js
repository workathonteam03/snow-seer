import { NOMINATIM_REVERSE_URL, REVERSE_GEOCODE_TIMEOUT_MS } from '../config.js';
import { fetchJson } from './http.js';

const text = (value) => (typeof value === 'string' && value.trim() ? value.trim() : null);

/** The nearest town's name from a Nominatim reverse answer, or null when it holds none. */
export function placeName(json) {
  const address = json?.address;
  for (const key of ['city', 'town', 'village', 'hamlet', 'municipality']) {
    const name = text(address?.[key]);
    if (name) return name;
  }
  return text(json?.name);
}

/**
 * Name the place at a position with one Nominatim request. Never rejects: offline, a bad position, a timeout
 * or any failure gives null. No headers are set (browsers forbid User-Agent and send the Referer themselves).
 */
export async function reverseGeocode(
  lat,
  lon,
  {
    fetchImpl,
    signal,
    timeoutMs = REVERSE_GEOCODE_TIMEOUT_MS,
    isOnline = () => globalThis.navigator?.onLine !== false,
  } = {},
) {
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || !isOnline()) return null;
  const params = new URLSearchParams({
    format: 'jsonv2',
    lat: String(lat),
    lon: String(lon),
    zoom: '10',
    addressdetails: '1',
    'accept-language': 'en',
  });
  try {
    return placeName(await fetchJson(`${NOMINATIM_REVERSE_URL}?${params}`, { fetchImpl, signal, timeoutMs }));
  } catch {
    return null;
  }
}
