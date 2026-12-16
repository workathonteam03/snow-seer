import { OPEN_METEO_GEOCODING_URL, GEOCODE_RESULT_COUNT } from '../config.js';
import { fetchJson } from './http.js';

const text = (value) => (typeof value === 'string' && value.trim() ? value : null);

/** Open-Meteo geocoding matches as `GeoPlace`s, in geocoder order ([] when there are none). */
export async function geocodePlaces(name, { fetchImpl, signal, timeoutMs, count = GEOCODE_RESULT_COUNT } = {}) {
  const params = new URLSearchParams({ name, count: String(count), language: 'en', format: 'json' });
  const json = await fetchJson(`${OPEN_METEO_GEOCODING_URL}?${params}`, { fetchImpl, signal, timeoutMs });
  const results = Array.isArray(json?.results) ? json.results : [];
  return results
    .filter((r) => typeof r?.name === 'string' && Number.isFinite(r.latitude) && Number.isFinite(r.longitude))
    .map((r) => ({
      id: r.id ?? null,
      name: r.name,
      label: [r.name, r.admin1, r.country].filter(text).join(', '),
      admin1: text(r.admin1),
      admin2: text(r.admin2),
      country: text(r.country),
      lat: r.latitude,
      lon: r.longitude,
    }));
}
