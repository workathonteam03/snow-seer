import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  buildForecastUrl,
  normalizeForecastResponse,
  summarizeDay,
  summarizeWeek,
  sliceDayHours,
  WeatherParseError,
} from '../src/lib/weather.js';
import { SKI_HOURS, CHART_HOURS } from '../src/config.js';
import { evaluateConditions, STATUS } from '../src/lib/decision.js';

const fixture = JSON.parse(readFileSync(new URL('./fixtures/forecast-2days.json', import.meta.url), 'utf8'));

describe('buildForecastUrl', () => {
  const url = new URL(
    buildForecastUrl([
      { lat: 47.123456, lon: 11.987654 },
      { lat: 46.5, lon: 10.25 },
    ]),
  );

  it('targets the Open-Meteo forecast endpoint', () => {
    expect(`${url.origin}${url.pathname}`).toBe('https://api.open-meteo.com/v1/forecast');
  });

  it('requests all 8 hourly variables, timezone=auto, 7 days, km/h', () => {
    const hourly = url.searchParams.get('hourly').split(',');
    expect(hourly).toHaveLength(8);
    for (const v of ['temperature_2m', 'snowfall', 'precipitation', 'rain', 'wind_speed_10m', 'visibility', 'snow_depth', 'weather_code']) {
      expect(hourly).toContain(v);
    }
    expect(url.searchParams.get('timezone')).toBe('auto');
    expect(url.searchParams.get('forecast_days')).toBe('7');
    expect(url.searchParams.get('wind_speed_unit')).toBe('kmh');
  });

  it('comma-joins coordinates rounded to 4 decimals', () => {
    expect(url.searchParams.get('latitude')).toBe('47.1235,46.5');
    expect(url.searchParams.get('longitude')).toBe('11.9877,10.25');
  });

  it('honours the days option', () => {
    const u = new URL(buildForecastUrl([{ lat: 1, lon: 2 }], { days: 3 }));
    expect(u.searchParams.get('forecast_days')).toBe('3');
  });
});

describe('normalizeForecastResponse', () => {
  it('wraps a single-location object into an array', () => {
    expect(normalizeForecastResponse(fixture, 1)).toEqual([fixture]);
  });

  it('keeps an array as is', () => {
    expect(normalizeForecastResponse([fixture, fixture], 2)).toHaveLength(2);
  });

  it('throws WeatherParseError on a length mismatch', () => {
    expect(() => normalizeForecastResponse([fixture], 2)).toThrow(WeatherParseError);
    expect(() => normalizeForecastResponse(fixture, 3)).toThrow(WeatherParseError);
  });

  it('throws WeatherParseError when hourly.time is missing', () => {
    expect(() => normalizeForecastResponse({ hourly: {} }, 1)).toThrow(WeatherParseError);
    expect(() => normalizeForecastResponse(null, 1)).toThrow(WeatherParseError);
  });

  it('throws WeatherParseError when a forecast has no hourly samples', () => {
    const empty = { hourly: { time: [] } };
    expect(() => normalizeForecastResponse(empty, 1)).toThrow(WeatherParseError);
    expect(() => normalizeForecastResponse(Array.from({ length: 12 }, () => empty), 12)).toThrow(WeatherParseError);
  });

  it('throws WeatherParseError when one forecast of a batch is empty', () => {
    expect(() => normalizeForecastResponse([fixture, { hourly: { time: [] } }], 2)).toThrow(WeatherParseError);
  });
});

describe('summarizeDay', () => {
  const day1 = summarizeDay(fixture, '2026-12-15');
  const day2 = summarizeDay(fixture, '2026-12-16');

  it('sums snowfall over all 24 hours, including hours outside ski hours', () => {
    expect(day1.snowfallCm).toBe(3);
  });

  it('takes the ski-hours max wind, ignoring a 70 km/h spike at 03:00', () => {
    expect(day1.windKmh).toBe(20);
  });

  it('takes the ski-hours min visibility, max rain, sum precipitation and mean temperature', () => {
    expect(day1.visibilityM).toBe(800);
    expect(day1.rainMmH).toBe(0.3);
    expect(day1.precipitationMm).toBe(0.8);
    expect(day1.temperatureC).toBe(-4.5);
  });

  it('converts the last non-null ski-hours snow depth from metres to cm', () => {
    expect(day1.snowDepthCm).toBe(92);
  });

  it('gives null for a field whose samples are all null', () => {
    expect(day2.visibilityM).toBeNull();
    expect(day2.snowDepthCm).toBeNull();
  });

  it('rounds 0.6 + 0.7 + 0.7 (1.9999… as a float sum) to exactly 2, so the engine sees "not > 2"', () => {
    // Guard on the fixture order: summed left to right these samples are NOT exactly 2.
    expect(0.6 + 0.7 + 0.7).not.toBe(2);
    expect(day2.snowfallCm).toBe(2);
    const decision = evaluateConditions({ ...day2, temperatureC: -5, windKmh: 10, rainMmH: 0, visibilityM: 10000 });
    expect(decision.status).toBe(STATUS.CAUTION);
    expect(decision.reasons.map((r) => r.code)).toContain('NOT_IDEAL');
  });

  it('carries the date', () => {
    expect(day1.date).toBe('2026-12-15');
  });

  it('returns null for an absent date', () => {
    expect(summarizeDay(fixture, '2026-12-20')).toBeNull();
  });
});

describe('summarizeWeek', () => {
  it('returns one entry per date in order', () => {
    const week = summarizeWeek(fixture);
    expect(week.map((d) => d.date)).toEqual(['2026-12-15', '2026-12-16']);
    expect(week[0]).toEqual(summarizeDay(fixture, '2026-12-15'));
  });
});

describe('sliceDayHours', () => {
  const at = (t) => fixture.hourly.time.indexOf(t);
  const synth = (time, over = {}) => ({ hourly: { time, temperature_2m: time.map(() => -5), snowfall: time.map(() => 0), wind_speed_10m: time.map(() => 10), visibility: time.map(() => 5000), ...over } });
  const dayTimes = (date, hours) => hours.map((h) => `${date}T${String(h).padStart(2, '0')}:00`);
  const allHours = Array.from({ length: 24 }, (_, i) => i);

  it('returns 10 entries 08-17 with local time keys', () => {
    const hours = sliceDayHours(fixture, '2026-12-15');
    expect(hours).toHaveLength(10);
    expect(hours.map((x) => x.hour)).toEqual([8, 9, 10, 11, 12, 13, 14, 15, 16, 17]);
    expect(hours[0].time).toBe('2026-12-15T08:00');
    expect(hours[9].time).toBe('2026-12-15T17:00');
    expect(Object.keys(hours[0]).sort()).toEqual(['hour', 'snowfallCm', 'temperatureC', 'time', 'visibilityM', 'windKmh']);
  });

  it('carries the raw fixture values (no rounding)', () => {
    const hours = sliceDayHours(fixture, '2026-12-16');
    for (const [i, t] of [[0, '2026-12-16T08:00'], [4, '2026-12-16T12:00'], [9, '2026-12-16T17:00']]) {
      const k = at(t);
      expect(hours[i].temperatureC).toBe(fixture.hourly.temperature_2m[k] ?? null);
      expect(hours[i].snowfallCm).toBe(fixture.hourly.snowfall[k] ?? null);
      expect(hours[i].windKmh).toBe(fixture.hourly.wind_speed_10m[k] ?? null);
      expect(hours[i].visibilityM).toBe(fixture.hourly.visibility[k] ?? null);
    }
    const raw = synth(dayTimes('2026-12-15', allHours), { temperature_2m: allHours.map(() => -3.14159) });
    expect(sliceDayHours(raw, '2026-12-15')[0].temperatureC).toBe(-3.14159);
  });

  it('null stays null: null, NaN, undefined, strings and a missing array give null, never 0', () => {
    const time = dayTimes('2026-12-15', allHours);
    const vis = allHours.map(() => 5000);
    vis[8] = null;
    vis[9] = Number.NaN;
    vis[10] = undefined;
    vis[11] = '800';
    const f = synth(time, { visibility: vis, wind_speed_10m: undefined });
    const hours = sliceDayHours(f, '2026-12-15');
    expect(hours.slice(0, 4).map((x) => x.visibilityM)).toEqual([null, null, null, null]);
    expect(hours[4].visibilityM).toBe(5000);
    expect(hours.every((x) => x.windKmh === null)).toBe(true);
    expect(hours[0].temperatureC).toBe(-5);
  });

  it('a missing hour gives an all-null entry for that hour', () => {
    const f = synth(dayTimes('2026-12-15', allHours.filter((x) => x !== 12)));
    const hours = sliceDayHours(f, '2026-12-15');
    expect(hours).toHaveLength(10);
    expect(hours[4]).toEqual({ hour: 12, time: '2026-12-15T12:00', temperatureC: null, snowfallCm: null, windKmh: null, visibilityM: null });
    expect(hours[5].windKmh).toBe(10);
  });

  it('gives null for a date outside the forecast and for malformed input', () => {
    expect(sliceDayHours(fixture, '2026-12-25')).toBeNull();
    expect(sliceDayHours(null, '2026-12-15')).toBeNull();
    expect(sliceDayHours({}, '2026-12-15')).toBeNull();
    expect(sliceDayHours({ hourly: { time: 'x' } }, '2026-12-15')).toBeNull();
  });

  it('matches on the string, never via Date (HH:30 maps by hour, first index wins)', () => {
    const time = ['2026-12-15T07:30', '2026-12-15T08:30', '2026-12-15T08:00', '2026-12-16T08:00'];
    const f = synth(time, { wind_speed_10m: [1, 2, 3, 4] });
    const hours = sliceDayHours(f, '2026-12-15');
    expect(hours[0].windKmh).toBe(2);
    expect(hours[0].time).toBe('2026-12-15T08:00');
    expect(hours[1].windKmh).toBeNull();
    expect(sliceDayHours(f, '2026-12-16')[0].windKmh).toBe(4);
  });

  it('takes a custom window and leaves the daily ski hours untouched', () => {
    expect(CHART_HOURS).toEqual({ from: 8, to: 17 });
    expect(SKI_HOURS).toEqual({ from: 9, to: 16 });
    expect(sliceDayHours(fixture, '2026-12-15', { from: 9, to: 11 }).map((x) => x.hour)).toEqual([9, 10, 11]);
  });
});
