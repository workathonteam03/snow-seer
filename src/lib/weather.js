import { FORECAST_DAYS, OPEN_METEO_FORECAST_URL, SKI_HOURS } from '../config.js';

export const HOURLY_VARIABLES = Object.freeze([
  'temperature_2m',
  'snowfall',
  'precipitation',
  'rain',
  'wind_speed_10m',
  'visibility',
  'snow_depth',
  'weather_code', // WMO code per hour; read by roadSafety (freezing rain/drizzle), not by summarizeDay
]);

export class WeatherParseError extends Error {
  constructor(message) {
    super(message);
    this.name = 'WeatherParseError';
  }
}

const round4 = (n) => Math.round(n * 1e4) / 1e4;
const round1 = (n) => (n === null ? null : Math.round(n * 10) / 10);

/** One batched Open-Meteo URL for every point (Invariant 4). */
export function buildForecastUrl(points, { days = FORECAST_DAYS } = {}) {
  const params = new URLSearchParams({
    latitude: points.map((p) => round4(p.lat)).join(','),
    longitude: points.map((p) => round4(p.lon)).join(','),
    hourly: HOURLY_VARIABLES.join(','),
    timezone: 'auto',
    forecast_days: String(days),
    wind_speed_unit: 'kmh',
  });
  return `${OPEN_METEO_FORECAST_URL}?${params}`;
}

/** Open-Meteo returns an object for one location and an array for several; always return an array. */
export function normalizeForecastResponse(json, count) {
  const list = Array.isArray(json) ? json : [json];
  if (list.length !== count) {
    throw new WeatherParseError(`Expected ${count} forecasts, got ${list.length}`);
  }
  for (const f of list) {
    if (!f || typeof f !== 'object' || !f.hourly || !Array.isArray(f.hourly.time)) {
      throw new WeatherParseError('Forecast is missing hourly.time');
    }
  }
  return list;
}

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

function pick(hourly, field, indices) {
  const values = hourly[field];
  if (!Array.isArray(values)) return [];
  return indices.map((i) => values[i]).filter(isNum);
}

const sum = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) : null);
const mean = (xs) => (xs.length ? sum(xs) / xs.length : null);
const max = (xs) => (xs.length ? Math.max(...xs) : null);
const min = (xs) => (xs.length ? Math.min(...xs) : null);

/**
 * Reduce one date's hourly samples to the values the decision engine uses (§2).
 * `time` strings are local "YYYY-MM-DDTHH:MM"; matching is done on the string, never via Date.
 */
export function summarizeDay(forecast, isoDate) {
  const time = forecast?.hourly?.time;
  if (!Array.isArray(time)) return null;
  const dayIdx = [];
  const skiIdx = [];
  time.forEach((t, i) => {
    if (typeof t !== 'string' || !t.startsWith(`${isoDate}T`)) return;
    dayIdx.push(i);
    const hour = Number(t.slice(11, 13));
    if (hour >= SKI_HOURS.from && hour <= SKI_HOURS.to) skiIdx.push(i);
  });
  if (dayIdx.length === 0) return null;

  const h = forecast.hourly;
  const depths = pick(h, 'snow_depth', skiIdx);
  const lastDepthM = depths.length ? depths[depths.length - 1] : null;

  return {
    date: isoDate,
    temperatureC: round1(mean(pick(h, 'temperature_2m', skiIdx))),
    snowfallCm: round1(sum(pick(h, 'snowfall', dayIdx))),
    windKmh: max(pick(h, 'wind_speed_10m', skiIdx)),
    visibilityM: min(pick(h, 'visibility', skiIdx)),
    rainMmH: max(pick(h, 'rain', skiIdx)),
    precipitationMm: round1(sum(pick(h, 'precipitation', skiIdx))),
    snowDepthCm: round1(lastDepthM === null ? null : lastDepthM * 100),
  };
}

/** One DayConditions per distinct date, in order. */
export function summarizeWeek(forecast) {
  const time = forecast?.hourly?.time;
  if (!Array.isArray(time)) return [];
  const dates = [];
  for (const t of time) {
    const d = typeof t === 'string' ? t.slice(0, 10) : null;
    if (d && !dates.includes(d)) dates.push(d);
  }
  return dates.map((d) => summarizeDay(forecast, d)).filter(Boolean);
}
