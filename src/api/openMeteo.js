import { fetchJson } from './http.js';
import { buildForecastUrl, normalizeForecastResponse } from '../lib/weather.js';

/** Exactly one request for all points (Invariant 4). */
export async function fetchForecasts(points, { fetchImpl, signal, timeoutMs } = {}) {
  if (points.length === 0) return [];
  const json = await fetchJson(buildForecastUrl(points), { fetchImpl, signal, timeoutMs });
  return normalizeForecastResponse(json, points.length);
}
