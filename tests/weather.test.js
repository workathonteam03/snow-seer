import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  buildForecastUrl,
  normalizeForecastResponse,
  summarizeDay,
  summarizeWeek,
  WeatherParseError,
} from '../src/lib/weather.js';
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
