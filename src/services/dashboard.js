import { loadResorts } from './resorts.js';
import { fetchForecasts } from '../api/openMeteo.js';
import { describeError, isAborted } from '../api/http.js';
import { sliceDayHours, summarizeDay, summarizeWeek } from '../lib/weather.js';
import { evaluateConditions } from '../lib/decision.js';
import { hasPowderAlarm } from '../lib/matchScore.js';
import { assessRoadSafety } from '../lib/roadSafety.js';
import { buildWeek, findGoldenDay } from '../lib/goldenDay.js';

/**
 * Resorts + one batched forecast request (Invariant 4). Weather failures do not throw;
 * an aborted request (a newer location took over) is rethrown. There is no default location: a missing
 * or non-finite origin is refused before any request.
 */
export async function loadDashboard(origin, { fetchImpl, signal, loadSkiAreas } = {}) {
  if (!origin || !Number.isFinite(origin.lat) || !Number.isFinite(origin.lon)) {
    throw new TypeError('loadDashboard needs a location with finite lat/lon');
  }
  const { resorts, source, notice } = await loadResorts(origin, { fetchImpl, signal, loadSkiAreas });
  let forecasts = null;
  let weatherError = null;
  try {
    forecasts = await fetchForecasts(resorts, { fetchImpl, signal });
  } catch (err) {
    if (isAborted(err)) throw err;
    weatherError = `Weather forecast unavailable (${describeError(err)}).`;
  }
  return { resorts, source, notice, forecasts, weatherError };
}

/**
 * Pure: rows for a date and skier level from cached forecasts (no network). Keeps resort order.
 * Each row carries `hourly`: the date's 08–17 samples for the hourly chart (null without data), so the
 * renderer never indexes `forecasts` (`state.rows` is ranked, `forecasts` follows resort order).
 * The selected date's `week` entry always equals the row's decision status and score.
 */
export function buildRows(resorts, forecasts, date, level) {
  return resorts.map((resort, i) => {
    const forecast = forecasts?.[i] ?? null;
    const conditions = forecast ? summarizeDay(forecast, date) : null;
    const decision = evaluateConditions(conditions, level);
    const week = forecast ? buildWeek(summarizeWeek(forecast), level) : [];
    return {
      resort,
      conditions,
      decision,
      score: decision.score,
      rawScore: decision.rawScore,
      powderAlarm: hasPowderAlarm(conditions),
      road: forecast ? assessRoadSafety(forecast, date) : null,
      week,
      goldenDay: findGoldenDay(week),
      hourly: forecast ? sliceDayHours(forecast, date) : null,
    };
  });
}
