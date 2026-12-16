import { fetchJson } from './http.js';
import { buildForecastUrl, normalizeForecastResponse } from '../lib/weather.js';

/** One request for all given points (Invariant 4: at most two per load, see dashboard). */
export async function fetchForecasts(points, { fetchImpl, signal, timeoutMs, elevations } = {}) {
  if (points.length === 0) return [];
  const json = await fetchJson(buildForecastUrl(points, { elevations }), { fetchImpl, signal, timeoutMs });
  return normalizeForecastResponse(json, points.length);
}
