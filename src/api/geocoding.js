import { OPEN_METEO_GEOCODING_URL } from '../config.js';
import { fetchJson } from './http.js';

/** First Open-Meteo geocoding match, or null when there is none. */
export async function geocodeCity(name, { fetchImpl, signal, timeoutMs } = {}) {
  const params = new URLSearchParams({ name, count: '1', language: 'en', format: 'json' });
  const json = await fetchJson(`${OPEN_METEO_GEOCODING_URL}?${params}`, { fetchImpl, signal, timeoutMs });
  const first = Array.isArray(json?.results) ? json.results[0] : null;
  if (!first || !Number.isFinite(first.latitude) || !Number.isFinite(first.longitude)) return null;
  const label = [first.name, first.admin1, first.country].filter((p) => typeof p === 'string' && p.trim()).join(', ');
  return { name: first.name, label, lat: first.latitude, lon: first.longitude };
}
