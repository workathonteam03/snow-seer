import { describe, it, expect } from 'vitest';
import { loadDashboard, buildRows } from '../src/services/dashboard.js';
import { SCORE_CAPS, SKIER_LEVELS, scoreConditions } from '../src/lib/decision.js';
import { summarizeDay, sliceDayHours, forecastElevationOf } from '../src/lib/weather.js';
import { assessRoadSafety } from '../src/lib/roadSafety.js';
import { routedFetch, jsonResponse, forecastResponseFor, forecastFixture, hang } from './helpers/fakeFetch.js';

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

// Three areas at increasing distance from ORIGIN; the middle one has no elevation, so a misaligned merge shows.
const threeAreas = async () => [
  { id: 'a', name: 'Alpha', lat: 47.01, lon: 11, elevationM: 2000 },
  { id: 'b', name: 'Beta', lat: 47.02, lon: 11 },
  { id: 'c', name: 'Gamma', lat: 47.03, lon: 11, elevationM: 1500 },
];

/** One forecast per requested point, tagged with its latitude and elevation (1000 for the valley). */
const perPoint = (url) => {
  const { searchParams } = new URL(url);
  const elevations = searchParams.has('elevation') ? searchParams.get('elevation').split(',').map(Number) : null;
  const list = searchParams
    .get('latitude')
    .split(',')
    .map((lat, i) => ({ ...forecastFixture, latitude: Number(lat), elevation: elevations ? elevations[i] : 1000 }));
  return jsonResponse(list.length === 1 ? list[0] : list);
};
const isMountain = (url) => new URL(url).searchParams.has('elevation');
const meteoUrls = (fetchImpl) => fetchImpl.calls.filter((c) => c.key === 'meteo').map((c) => new URL(c.url));

describe('loadDashboard: mid-mountain and valley forecasts', () => {
  it('requests the valley for all resorts and the mountain only for those with elevationM, merged at their own index', async () => {
    const fetchImpl = routedFetch({ meteo: perPoint });
    const res = await loadDashboard(ORIGIN, { fetchImpl, loadSkiAreas: threeAreas });
    const urls = meteoUrls(fetchImpl);
    expect(urls).toHaveLength(2);
    const valley = urls.find((u) => !u.searchParams.has('elevation'));
    const mountain = urls.find((u) => u.searchParams.has('elevation'));
    expect(valley.searchParams.get('latitude')).toBe('47.01,47.02,47.03');
    expect(mountain.searchParams.get('latitude')).toBe('47.01,47.03');
    expect(mountain.searchParams.get('elevation')).toBe('2000,1500');
    expect(res.forecasts.map((f) => f.latitude)).toEqual(res.resorts.map((r) => r.lat));
    expect(res.roadForecasts.map((f) => f.latitude)).toEqual(res.resorts.map((r) => r.lat));
    expect(res.forecasts.map((f) => f.elevation)).toEqual([2000, 1000, 1500]);
    expect(res.forecasts[1]).toBe(res.roadForecasts[1]);
    expect(res.roadForecasts.map((f) => f.elevation)).toEqual([1000, 1000, 1000]);
    expect(res.weatherError).toBeNull();
  });

  it.each([
    ['mountain', isMountain],
    ['valley', (url) => !isMountain(url)],
  ])('a %s request 500 nulls both forecast sets', async (_name, fails) => {
    const fetchImpl = routedFetch({ meteo: (url) => (fails(url) ? jsonResponse('boom', 500) : perPoint(url)) });
    const res = await loadDashboard(ORIGIN, { fetchImpl, loadSkiAreas: threeAreas });
    expect(res.forecasts).toBeNull();
    expect(res.roadForecasts).toBeNull();
    expect(res.weatherError).toBe('Weather forecast unavailable (HTTP 500).');
  });

  it.each([
    ['answered', (url) => perPoint(url)],
    ['failed', () => jsonResponse('boom', 500)],
  ])('an abort while the mountain request hangs rejects with kind aborted (valley %s)', async (_name, valley) => {
    const controller = new AbortController();
    const fetchImpl = routedFetch({ meteo: (url, init) => (isMountain(url) ? hang(init) : valley(url)) });
    const pending = loadDashboard(ORIGIN, { fetchImpl, signal: controller.signal, loadSkiAreas: threeAreas });
    setTimeout(() => controller.abort(), 10);
    await expect(pending).rejects.toMatchObject({ kind: 'aborted' });
  });
});

describe('buildRows: road from the valley, everything else from the ski forecast', () => {
  const resort = { id: 'a', name: 'Alpha', lat: 47, lon: 11, distanceKm: 1, elevationM: 1568 };
  const date = '2026-12-15';
  const mountain = { ...forecastFixture, elevation: 1568 };
  const time = forecastFixture.hourly.time;
  const valley = {
    ...forecastFixture,
    elevation: 1000,
    hourly: { ...forecastFixture.hourly, weather_code: time.map((t) => (t === `${date}T10:00` ? 66 : 0)) },
  };
  const dry = { ...mountain, hourly: { ...mountain.hourly, weather_code: time.map(() => 0) } };

  it('takes road from roadForecasts and the ski fields from forecasts', () => {
    const [row] = buildRows([resort], [dry], date, 'intermediate', [valley]);
    expect(row.road.blackIce).toBe(true);
    expect(row.road).toEqual(assessRoadSafety(valley, date));
    expect(row.conditions).toEqual(summarizeDay(dry, date));
    expect(row.hourly).toEqual(sliceDayHours(dry, date));
    expect(row.forecastElevation).toEqual({ m: 1568, basis: 'mid-mountain' });
  });

  it('uses forecasts for road too without the 5th argument', () => {
    const [row] = buildRows([resort], [dry], date, 'intermediate');
    expect(row.road).toEqual(assessRoadSafety(dry, date));
    expect(row.forecastElevation).toEqual(forecastElevationOf(resort, dry));
  });
});

describe('loadDashboard', () => {
  it('a second load for the same origin requests the forecast again (no cache)', async () => {
    const fetchImpl = routedFetch({ meteo: perPoint });
    await loadDashboard(INNSBRUCK, { fetchImpl });
    const first = fetchImpl.count('meteo');
    await loadDashboard(INNSBRUCK, { fetchImpl });
    expect(fetchImpl.count('meteo')).toBe(2 * first);
  });

  it('answers from the bundled dataset at Innsbruck: 0 Overpass calls, valley and mountain Open-Meteo calls', async () => {
    const fetchImpl = routedFetch({ meteo: perPoint });
    const res = await loadDashboard(INNSBRUCK, { fetchImpl });
    expect(res.source).toBe('openskimap');
    expect(fetchImpl.count('overpass')).toBe(0);
    expect(fetchImpl.count('meteo')).toBe(2);
    expect(res.forecasts).toHaveLength(res.resorts.length);
    const withElevation = res.resorts.filter((r) => Number.isFinite(r.elevationM));
    const mountain = meteoUrls(fetchImpl).find((u) => u.searchParams.has('elevation'));
    expect(mountain.searchParams.get('elevation').split(',').map(Number)).toEqual(
      withElevation.map((r) => r.elevationM),
    );
    expect(res.resorts.find((r) => r.name.includes('Nordkette'))?.elevationM).toBe(1568);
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
    expect(meteoUrl.searchParams.has('elevation')).toBe(false);
    expect(res.roadForecasts).toEqual(res.forecasts);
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
    expect(
      rows.every(
        (r) =>
          r.decision.status === 'UNKNOWN' &&
          r.conditions === null &&
          r.goldenDay === null &&
          r.road === null &&
          r.powderAlarm === false &&
          r.week.length === 0 &&
          r.hourly === null &&
          r.forecastElevation === null,
      ),
    ).toBe(true);
  });

  it('an empty forecast (200 with no hourly samples) sets weatherError and rows are UNKNOWN', async () => {
    const empty = (url) =>
      new URL(url).searchParams
        .get('latitude')
        .split(',')
        .map(() => ({ hourly: { time: [] } }));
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
    expect(
      rows.every(
        (r) =>
          r.decision.status === 'UNKNOWN' &&
          r.conditions === null &&
          r.goldenDay === null &&
          r.road === null &&
          r.powderAlarm === false &&
          r.week.length === 0 &&
          r.hourly === null,
      ),
    ).toBe(true);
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
    await expect(
      loadDashboard(ORIGIN, { fetchImpl, signal: controller.signal, loadSkiAreas: noDataset }),
    ).rejects.toMatchObject({ kind: 'aborted' });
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
    await expect(
      loadDashboard(ORIGIN, { fetchImpl, signal: controller.signal, loadSkiAreas: noDataset }),
    ).rejects.toMatchObject({ kind: 'aborted' });
  });

  it('refuses a missing or non-finite origin without fetching (no default location)', async () => {
    const fetchImpl = routedFetch({});
    const loadSkiAreas = async () => {
      throw new Error('dataset must not be read');
    };
    for (const origin of [
      null,
      undefined,
      { lat: Number.NaN, lon: 1 },
      { lat: 1, lon: Infinity },
      { lat: '47', lon: 11 },
    ]) {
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
    expect(Object.keys(row.week[0]).sort()).toEqual([
      'date',
      'powderAlarm',
      'rawScore',
      'score',
      'snowfallCm',
      'status',
      'windKmh',
    ]);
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
