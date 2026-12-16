import { CHART_HOURS, FORECAST_DAYS, OPEN_METEO_FORECAST_URL, PAST_DAYS, SKI_HOURS } from '../config.js';
import { addDaysISO } from './dates.js';

export const HOURLY_VARIABLES = Object.freeze([
  'temperature_2m',
  'snowfall',
  'precipitation',
  'rain',
  'wind_speed_10m',
  'visibility',
  'snow_depth',
  'weather_code', // WMO code per hour; read by roadSafety (freezing rain/drizzle), not by summarizeDay
  'apparent_temperature',
  'wind_gusts_10m',
]);

export class WeatherParseError extends Error {
  constructor(message) {
    super(message);
    this.name = 'WeatherParseError';
  }
}

const round4 = (n) => Math.round(n * 1e4) / 1e4;
const round1 = (n) => (n === null ? null : Math.round(n * 10) / 10);

/**
 * One batched Open-Meteo URL for the given points (Invariant 4: at most two per load, see dashboard).
 * `elevations` (metres), when given, is aligned with `points`; `nan` is never sent because it is not the
 * same as omitting the parameter.
 */
export function buildForecastUrl(points, { days = FORECAST_DAYS, pastDays = PAST_DAYS, elevations } = {}) {
  if (
    elevations !== undefined &&
    !(Array.isArray(elevations) && elevations.length === points.length && elevations.every(Number.isFinite))
  ) {
    throw new TypeError('elevations must be finite metres aligned with points');
  }
  const params = new URLSearchParams({
    latitude: points.map((p) => round4(p.lat)).join(','),
    longitude: points.map((p) => round4(p.lon)).join(','),
    hourly: HOURLY_VARIABLES.join(','),
    timezone: 'auto',
    forecast_days: String(days),
    past_days: String(pastDays),
    wind_speed_unit: 'kmh',
  });
  if (elevations !== undefined) params.set('elevation', elevations.map((e) => Math.round(e)).join(','));
  return `${OPEN_METEO_FORECAST_URL}?${params}`;
}

/**
 * The height the ski values are for, from the response's `elevation`: `{m, basis}` or `null` without one.
 * `basis` is `'mid-mountain'` when the resort has `elevationM`, else `'location'`.
 */
export function forecastElevationOf(resort, forecast) {
  if (!forecast || !Number.isFinite(forecast.elevation)) return null;
  return {
    m: Math.round(forecast.elevation),
    basis: Number.isFinite(resort?.elevationM) ? 'mid-mountain' : 'location',
  };
}

/** Open-Meteo returns an object for one location and an array for several; always return an array. A forecast without hourly samples is an invalid response. */
export function normalizeForecastResponse(json, count) {
  const list = Array.isArray(json) ? json : [json];
  if (list.length !== count) {
    throw new WeatherParseError(`Expected ${count} forecasts, got ${list.length}`);
  }
  for (const f of list) {
    if (!f || typeof f !== 'object' || !f.hourly || !Array.isArray(f.hourly.time)) {
      throw new WeatherParseError('Forecast is missing hourly.time');
    }
    if (f.hourly.time.length === 0) {
      throw new WeatherParseError('Forecast has no hourly samples');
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

/**
 * Second most extreme value (`'high'` = second highest, `'low'` = second lowest) of a copy of `values`.
 * A lone sample is returned as is (the best evidence there is); no samples give null.
 * "2nd-highest above a limit" is equivalent to "at least two hours above it".
 */
function secondWorst(values, worst) {
  if (values.length === 0) return null;
  const sorted = [...values].sort((x, y) => (worst === 'high' ? y - x : x - y));
  return sorted.length >= 2 ? sorted[1] : sorted[0];
}

const prevDayFreshFrom = 17;
const freshWindowTo = 16;

/** Sum of snowfall over the fresh-snow window of `isoDate` (prev 17:00-23:00 + day 00:00-16:00); null without a finite sample. */
function freshWindowSum(h, time, isoDate) {
  const prev = addDaysISO(isoDate, -1);
  const idx = [];
  time.forEach((t, i) => {
    if (typeof t !== 'string' || t[10] !== 'T') return;
    const date = t.slice(0, 10);
    const hour = Number(t.slice(11, 13));
    if ((date === prev && hour >= prevDayFreshFrom) || (date === isoDate && hour <= freshWindowTo)) idx.push(i);
  });
  return sum(pick(h, 'snowfall', idx));
}

/**
 * Reduce one date's hourly samples to the values the decision engine uses (§2).
 * `time` strings are local "YYYY-MM-DDTHH:MM"; matching is done on the string, never via Date.
 * Wind, gusts, visibility and rain take the 2nd-worst ski hour, so one outlier hour cannot decide the day.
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

  const w0 = freshWindowSum(h, time, isoDate);
  const w1 = freshWindowSum(h, time, addDaysISO(isoDate, -1));
  const w2 = freshWindowSum(h, time, addDaysISO(isoDate, -2));
  const freshSnowCm = w0 === null ? null : round1(w0 + 0.5 * (w1 ?? 0) + 0.25 * (w2 ?? 0));

  return {
    date: isoDate,
    temperatureC: round1(mean(pick(h, 'temperature_2m', skiIdx))),
    feelsLikeC: round1(mean(pick(h, 'apparent_temperature', skiIdx))),
    snowfallCm: round1(w0),
    snowfallDayCm: round1(sum(pick(h, 'snowfall', dayIdx))),
    freshSnowCm,
    snowDepthCm: round1(lastDepthM === null ? null : lastDepthM * 100),
    windKmh: secondWorst(pick(h, 'wind_speed_10m', skiIdx), 'high'),
    gustKmh: secondWorst(pick(h, 'wind_gusts_10m', skiIdx), 'high'),
    visibilityM: secondWorst(pick(h, 'visibility', skiIdx), 'low'),
    rainMmH: secondWorst(pick(h, 'rain', skiIdx), 'high'),
    precipitationMm: round1(sum(pick(h, 'precipitation', skiIdx))),
  };
}

const pad2 = (n) => String(n).padStart(2, '0');

/**
 * Raw hourly samples of one date for the chart window, one entry per hour (08–17 by default).
 * Same string-matching rule as summarizeDay (resort-local, no Date); a missing or non-finite value is null, never 0.
 * Returns null when the forecast has no sample for the date.
 */
export function sliceDayHours(forecast, isoDate, window = CHART_HOURS) {
  const time = forecast?.hourly?.time;
  if (!Array.isArray(time)) return null;
  const indexByHour = new Map();
  let found = false;
  time.forEach((t, i) => {
    if (typeof t !== 'string' || t.slice(0, 10) !== isoDate || t[10] !== 'T') return;
    found = true;
    const hour = Number(t.slice(11, 13));
    if (!indexByHour.has(hour)) indexByHour.set(hour, i);
  });
  if (!found) return null;

  const h = forecast.hourly;
  const value = (field, i) => {
    const values = h[field];
    if (i === undefined || !Array.isArray(values)) return null;
    return isNum(values[i]) ? values[i] : null;
  };
  const out = [];
  for (let hour = window.from; hour <= window.to; hour += 1) {
    const i = indexByHour.get(hour);
    out.push({
      hour,
      time: `${isoDate}T${pad2(hour)}:00`,
      temperatureC: value('temperature_2m', i),
      snowfallCm: value('snowfall', i),
      windKmh: value('wind_speed_10m', i),
      visibilityM: value('visibility', i),
    });
  }
  return out;
}

/**
 * One DayConditions per distinct date, in order. The first `pastDays` dates are history: they are input to the
 * fresh-snow sum only and are not returned.
 */
export function summarizeWeek(forecast, { pastDays = PAST_DAYS } = {}) {
  const time = forecast?.hourly?.time;
  if (!Array.isArray(time)) return [];
  const dates = [];
  for (const t of time) {
    const d = typeof t === 'string' ? t.slice(0, 10) : null;
    if (d && !dates.includes(d)) dates.push(d);
  }
  return dates
    .slice(pastDays)
    .map((d) => summarizeDay(forecast, d))
    .filter(Boolean);
}
