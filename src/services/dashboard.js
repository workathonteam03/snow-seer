import { loadResorts } from './resorts.js';
import { fetchForecasts } from '../api/openMeteo.js';
import { describeError, isAborted } from '../api/http.js';
import { forecastElevationOf, sliceDayHours, summarizeDay, summarizeWeek } from '../lib/weather.js';
import { evaluateConditions } from '../lib/decision.js';
import { hasPowderAlarm } from '../lib/matchScore.js';
import { assessRoadSafety } from '../lib/roadSafety.js';
import { buildWeek, findGoldenDay } from '../lib/goldenDay.js';

/**
 * The two forecast sets of one load, both in resort order (Invariant 4: at most two batched requests, made
 * concurrently). `roadForecasts` are at the resort location (valley); `forecasts` are at mid-mountain for resorts
 * with `elevationM` and the valley entry otherwise. All or nothing: an abort, else the first failure, is thrown.
 */
async function fetchSkiAndRoadForecasts(resorts, { fetchImpl, signal }) {
  const mountainIdx = resorts.flatMap((r, i) => (Number.isFinite(r.elevationM) ? [i] : []));
  const settled = await Promise.allSettled([
    fetchForecasts(resorts, { fetchImpl, signal }),
    fetchForecasts(
      mountainIdx.map((i) => resorts[i]),
      { fetchImpl, signal, elevations: mountainIdx.map((i) => resorts[i].elevationM) },
    ),
  ]);
  const errors = settled.filter((s) => s.status === 'rejected').map((s) => s.reason);
  if (errors.length > 0) throw errors.find(isAborted) ?? errors[0];
  const [roadForecasts, mountain] = settled.map((s) => s.value);
  const forecasts = [...roadForecasts];
  mountainIdx.forEach((i, j) => {
    forecasts[i] = mountain[j];
  });
  return { forecasts, roadForecasts };
}

/**
 * Resorts + their ski and road forecasts. Weather failures do not throw;
 * an aborted request (a newer location took over) is rethrown. There is no default location: a missing
 * or non-finite origin is refused before any request.
 */
export async function loadDashboard(origin, { fetchImpl, signal, loadSkiAreas, radiusKm = null } = {}) {
  if (!origin || !Number.isFinite(origin.lat) || !Number.isFinite(origin.lon)) {
    throw new TypeError('loadDashboard needs a location with finite lat/lon');
  }
  const { resorts, source, notice, coverage } = await loadResorts(origin, {
    fetchImpl,
    signal,
    loadSkiAreas,
    radiusKm,
  });
  let forecasts = null;
  let roadForecasts = null;
  let weatherError = null;
  try {
    ({ forecasts, roadForecasts } = await fetchSkiAndRoadForecasts(resorts, { fetchImpl, signal }));
  } catch (err) {
    if (isAborted(err)) throw err;
    weatherError = `Weather forecast unavailable (${describeError(err)}).`;
  }
  return { resorts, source, notice, coverage, forecasts, roadForecasts, weatherError };
}

/**
 * Pure: rows for a date and skier level from cached forecasts (no network). Keeps resort order.
 * Each row carries `hourly`: the date's 08–17 samples for the hourly chart (null without data), so the
 * renderer never indexes `forecasts` (`state.rows` is ranked, `forecasts` follows resort order).
 * The selected date's `week` entry always equals the row's decision status and score.
 * `road` comes from `roadForecasts` (valley level); every other field from `forecasts` (the ski forecast).
 */
export function buildRows(resorts, forecasts, date, level, roadForecasts = forecasts) {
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
      road: roadForecasts?.[i] ? assessRoadSafety(roadForecasts[i], date) : null,
      week,
      goldenDay: findGoldenDay(week),
      hourly: forecast ? sliceDayHours(forecast, date) : null,
      forecastElevation: forecastElevationOf(resort, forecast),
    };
  });
}
