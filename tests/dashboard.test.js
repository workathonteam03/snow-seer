import { describe, it, expect } from 'vitest';
import { loadDashboard, buildRows } from '../src/services/dashboard.js';
import { SCORE_CAPS, SKIER_LEVELS, scoreConditions } from '../src/lib/decision.js';
import { summarizeDay, sliceDayHours } from '../src/lib/weather.js';
import { assessRoadSafety } from '../src/lib/roadSafety.js';
import { routedFetch, jsonResponse, forecastResponseFor, hang } from './helpers/fakeFetch.js';

const ORIGIN = { lat: 47, lon: 11 };
const INNSBRUCK = { lat: 47.2692, lon: 11.4041 };
// ORIGIN lies inside the bundled dataset's coverage: the Overpass tests disable it.
const noDataset = async () => [];
const manyResorts = {
  elements: Array.from({ length: 20 }, (_, i) => ({
    type: 'node',
    id: i + 1,
    lat: 47 + i * 0.01,
    lon: 11,
    tags: { sport: 'skiing', name: `Resort ${i + 1}` },
  })),
};

describe('loadDashboard', () => {
  it('answers from the bundled dataset at Innsbruck: 0 Overpass calls, 1 Open-Meteo call', async () => {
    const fetchImpl = routedFetch({ meteo: (url) => jsonResponse(forecastResponseFor(url)) });
    const res = await loadDashboard(INNSBRUCK, { fetchImpl });
    expect(res.source).toBe('openskimap');
    expect(fetchImpl.count('overpass')).toBe(0);
    expect(fetchImpl.count('meteo')).toBe(1);
    expect(res.forecasts).toHaveLength(res.resorts.length);
  });

  it('makes exactly 1 Overpass call and 1 Open-Meteo call for 12 resorts', async () => {
    const fetchImpl = routedFetch({
      overpass: () => jsonResponse(manyResorts),
      meteo: (url) => jsonResponse(forecastResponseFor(url)),
    });
    const res = await loadDashboard(ORIGIN, { fetchImpl, loadSkiAreas: noDataset });
    expect(fetchImpl.count('overpass')).toBe(1);
    expect(fetchImpl.count('meteo')).toBe(1);
    expect(res.resorts).toHaveLength(12);
    expect(res.forecasts).toHaveLength(12);
    expect(res.weatherError).toBeNull();
    expect(res.source).toBe('overpass');
    const meteoUrl = new URL(fetchImpl.calls.find((c) => c.key === 'meteo').url);
    expect(meteoUrl.searchParams.get('latitude').split(',')).toHaveLength(12);
  });

  it('a weather 500 sets weatherError, does not throw, and rows are UNKNOWN', async () => {
    const fetchImpl = routedFetch({
      overpass: () => jsonResponse(manyResorts),
      meteo: () => jsonResponse('boom', 500),
    });
    const res = await loadDashboard(ORIGIN, { fetchImpl, loadSkiAreas: noDataset });
    expect(res.forecasts).toBeNull();
    expect(res.weatherError).toBe('Weather forecast unavailable (HTTP 500).');
    const rows = buildRows(res.resorts, res.forecasts, '2026-12-15', 'intermediate');
    expect(rows).toHaveLength(12);
    expect(rows.every((r) => r.decision.status === 'UNKNOWN' && r.conditions === null && r.goldenDay === null && r.road === null && r.powderAlarm === false && r.week.length === 0 && r.hourly === null)).toBe(true);
  });

  it('an empty forecast (200 with no hourly samples) sets weatherError and rows are UNKNOWN', async () => {
    const empty = (url) => new URL(url).searchParams.get('latitude').split(',').map(() => ({ hourly: { time: [] } }));
    const fetchImpl = routedFetch({
      overpass: () => jsonResponse(manyResorts),
      meteo: (url) => jsonResponse(empty(url)),
    });
    const res = await loadDashboard(ORIGIN, { fetchImpl, loadSkiAreas: noDataset });
    expect(fetchImpl.count('meteo')).toBe(1);
    expect(res.forecasts).toBeNull();
    expect(res.weatherError).toBe('Weather forecast unavailable (invalid response).');
    const rows = buildRows(res.resorts, res.forecasts, '2026-12-15', 'intermediate');
    expect(rows).toHaveLength(12);
    expect(rows.every((r) => r.decision.status === 'UNKNOWN' && r.conditions === null && r.goldenDay === null && r.road === null && r.powderAlarm === false && r.week.length === 0 && r.hourly === null)).toBe(true);
  });

  it('an all-mirrors-failed load returns no resorts, the error notice and makes no forecast call', async () => {
    const fetchImpl = routedFetch({
      overpass: () => jsonResponse('busy', 429),
      meteo: (url) => jsonResponse(forecastResponseFor(url)),
    });
    const res = await loadDashboard(ORIGIN, { fetchImpl, loadSkiAreas: noDataset });
    expect(res.source).toBeNull();
    expect(res.resorts).toEqual([]);
    expect(res.notice.kind).toBe('error');
    expect(res.notice.message).toContain('HTTP 429');
    expect(res.forecasts).toEqual([]);
    expect(fetchImpl.count('meteo')).toBe(0);
  });

  it('an already-aborted signal rejects with kind aborted', async () => {
    const controller = new AbortController();
    controller.abort();
    const fetchImpl = routedFetch({
      overpass: () => jsonResponse(manyResorts),
      meteo: (url) => jsonResponse(forecastResponseFor(url)),
    });
    await expect(loadDashboard(ORIGIN, { fetchImpl, signal: controller.signal, loadSkiAreas: noDataset })).rejects.toMatchObject({ kind: 'aborted' });
  });

  it('an abort during the weather call rejects with kind aborted (no weatherError result)', async () => {
    const controller = new AbortController();
    const fetchImpl = routedFetch({
      overpass: () => jsonResponse(manyResorts),
      meteo: (_url, init) => {
        queueMicrotask(() => controller.abort());
        return hang(init);
      },
    });
    await expect(loadDashboard(ORIGIN, { fetchImpl, signal: controller.signal, loadSkiAreas: noDataset })).rejects.toMatchObject({ kind: 'aborted' });
  });

  it('refuses a missing or non-finite origin without fetching (no default location)', async () => {
    const fetchImpl = routedFetch({});
    const loadSkiAreas = async () => {
      throw new Error('dataset must not be read');
    };
    for (const origin of [null, undefined, { lat: Number.NaN, lon: 1 }, { lat: 1, lon: Infinity }, { lat: '47', lon: 11 }]) {
      await expect(loadDashboard(origin, { fetchImpl, loadSkiAreas })).rejects.toThrow(TypeError);
    }
    expect(fetchImpl.calls).toHaveLength(0);
  });
});

describe('buildRows', () => {
  it('re-reduces cached forecasts for another date or level without fetching', async () => {
    const fetchImpl = routedFetch({
      overpass: () => jsonResponse(manyResorts),
      meteo: (url) => jsonResponse(forecastResponseFor(url)),
    });
    const res = await loadDashboard(ORIGIN, { fetchImpl, loadSkiAreas: noDataset });
    const callsBefore = fetchImpl.calls.length;

    const day1 = buildRows(res.resorts, res.forecasts, '2026-12-15', 'intermediate');
    const day2 = buildRows(res.resorts, res.forecasts, '2026-12-16', 'intermediate');
    const day2Beginner = buildRows(res.resorts, res.forecasts, '2026-12-16', 'beginner');

    expect(fetchImpl.calls.length).toBe(callsBefore);
    expect(day1[0].conditions.date).toBe('2026-12-15');
    expect(day2[0].conditions.date).toBe('2026-12-16');
    // 2026-12-16: wind 25 → intermediate CAUTION (snow 2 not ideal), beginner CAUTION (wind 25 ≥ 20).
    expect(day2[0].decision.level).toBe('intermediate');
    expect(day2Beginner[0].decision.level).toBe('beginner');
    expect(day2Beginner[0].decision.reasons.map((r) => r.code)).toContain('WIND_STRONG');
    // hourly follows the date, still without a fetch
    expect(day1[0].hourly[0].time.startsWith('2026-12-15')).toBe(true);
    expect(day2[0].hourly[0].time.startsWith('2026-12-16')).toBe(true);
    expect(fetchImpl.calls.length).toBe(callsBefore);
    expect(fetchImpl.count('meteo')).toBe(1);
  });

  it('carries the resort, the week, the golden day, the powder alarm and the road safety', () => {
    const resorts = [{ id: 'r', name: 'R', lat: 47, lon: 11, distanceKm: 1 }];
    const forecasts = [forecastResponseFor('https://api.open-meteo.com/v1/forecast?latitude=47&longitude=11')];
    const [row] = buildRows(resorts, forecasts, '2026-12-15', 'intermediate');
    expect(row.resort).toBe(resorts[0]);
    expect(row.week).toHaveLength(2);
    expect(row.rawScore).toBe(row.decision.rawScore);
    expect(Object.keys(row.week[0]).sort()).toEqual(['date', 'powderAlarm', 'rawScore', 'score', 'snowfallCm', 'status', 'windKmh']);
    expect(row.goldenDay).toBe(row.week.find((d) => d.date === row.goldenDay.date));
    expect(row.goldenDay.date).toBe('2026-12-15');
    expect(row.powderAlarm).toBe(false);
    expect(row.road).toEqual(assessRoadSafety(forecasts[0], '2026-12-15'));
    expect(row).not.toHaveProperty('bestDay');
    expect(row.hourly).toHaveLength(10);
    expect(row.hourly).toEqual(sliceDayHours(forecasts[0], '2026-12-15'));
  });

  it('flags the powder alarm above 15 cm of day snowfall', () => {
    const base = forecastResponseFor('https://api.open-meteo.com/v1/forecast?latitude=47&longitude=11');
    const snowy = structuredClone(base);
    snowy.hourly.snowfall = snowy.hourly.snowfall.map((v, i) => (i === 58 ? 14.6 : v));
    expect(summarizeDay(snowy, '2026-12-15').snowfallCm).toBeGreaterThan(15);
    const [row] = buildRows([{ id: 'r', name: 'R', lat: 47, lon: 11, distanceKm: 1 }], [snowy], '2026-12-15', 'powder');
    expect(row.powderAlarm).toBe(true);
    expect(row.week[0].powderAlarm).toBe(true);
  });

  it("the selected date's week entry equals the row's decision and score, for every level", () => {
    const resorts = [{ id: 'r', name: 'R', lat: 47, lon: 11, distanceKm: 1 }];
    const forecasts = [forecastResponseFor('https://api.open-meteo.com/v1/forecast?latitude=47&longitude=11')];
    for (const level of SKIER_LEVELS) {
      for (const date of ['2026-12-15', '2026-12-16']) {
        const [row] = buildRows(resorts, forecasts, date, level);
        const entry = row.week.find((d) => d.date === date);
        expect(entry.status).toBe(row.decision.status);
        expect(entry.score).toBe(row.score);
        expect(entry.rawScore).toBe(row.rawScore);
      }
    }
  });

  it('gives an UNKNOWN row when the date is outside the forecast', () => {
    const resorts = [{ id: 'r', name: 'R', lat: 47, lon: 11, distanceKm: 1 }];
    const forecasts = [forecastResponseFor('https://api.open-meteo.com/v1/forecast?latitude=47&longitude=11')];
    const [row] = buildRows(resorts, forecasts, '2026-12-25', 'intermediate');
    expect(row.conditions).toBeNull();
    expect(row.decision.status).toBe('UNKNOWN');
    expect(row.road).toBeNull();
    expect(row.powderAlarm).toBe(false);
    expect(row.hourly).toBeNull();
  });

  it('carries a score consistent with the status', async () => {
    const fetchImpl = routedFetch({
      overpass: () => jsonResponse(manyResorts),
      meteo: (url) => jsonResponse(forecastResponseFor(url)),
    });
    const res = await loadDashboard(ORIGIN, { fetchImpl, loadSkiAreas: noDataset });
    for (const level of SKIER_LEVELS) {
      for (const date of ['2026-12-15', '2026-12-16', '2026-12-25']) {
        for (const row of buildRows(res.resorts, res.forecasts, date, level)) {
          expect(row.score).toBe(scoreConditions(row.conditions, level));
          expect(row.score).toBe(row.decision.score);
          if (row.decision.status === 'UNKNOWN') expect(row.score).toBeNull();
          else expect(row.score).toBeLessThanOrEqual(SCORE_CAPS[row.decision.status]);
        }
      }
    }
  });

  it('keeps resort order', () => {
    const resorts = ['c', 'a', 'b'].map((id, i) => ({ id, name: id, lat: 47, lon: 11, distanceKm: 3 - i }));
    const forecast = forecastResponseFor('https://api.open-meteo.com/v1/forecast?latitude=47&longitude=11');
    // Middle resort without a forecast → UNKNOWN; order must still follow `resorts`.
    const rows = buildRows(resorts, [forecast, null, forecast], '2026-12-15', 'intermediate');
    expect(rows.map((r) => r.resort.id)).toEqual(['c', 'a', 'b']);
    expect(rows[1].score).toBeNull();
    expect(rows[1].hourly).toBeNull();
    expect(rows[0].hourly).toHaveLength(10);
  });
});
