import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  buildForecastUrl,
  normalizeForecastResponse,
  summarizeDay,
  summarizeWeek,
  sliceDayHours,
  forecastElevationOf,
  WeatherParseError,
} from '../src/lib/weather.js';
import { SKI_HOURS, CHART_HOURS } from '../src/config.js';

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

  it('requests the 10 hourly variables in order, timezone=auto, 7 days, 2 past days, km/h', () => {
    const hourly = url.searchParams.get('hourly').split(',');
    expect(hourly).toHaveLength(10);
    expect(url.searchParams.get('hourly').endsWith('weather_code,apparent_temperature,wind_gusts_10m')).toBe(true);
    for (const v of [
      'temperature_2m',
      'snowfall',
      'precipitation',
      'rain',
      'wind_speed_10m',
      'visibility',
      'snow_depth',
    ]) {
      expect(hourly).toContain(v);
    }
    expect(url.searchParams.get('timezone')).toBe('auto');
    expect(url.searchParams.get('forecast_days')).toBe('7');
    expect(url.searchParams.get('past_days')).toBe('2');
    expect(url.searchParams.get('wind_speed_unit')).toBe('kmh');
  });

  it('honours pastDays: 0 and uses one URL for several points', () => {
    const u = new URL(
      buildForecastUrl(
        [
          { lat: 1, lon: 2 },
          { lat: 3, lon: 4 },
        ],
        { pastDays: 0 },
      ),
    );
    expect(u.searchParams.get('past_days')).toBe('0');
    expect(u.searchParams.get('latitude')).toBe('1,3');
  });

  it('comma-joins coordinates rounded to 4 decimals', () => {
    expect(url.searchParams.get('latitude')).toBe('47.1235,46.5');
    expect(url.searchParams.get('longitude')).toBe('11.9877,10.25');
  });

  it('adds an aligned, rounded elevation list in point order', () => {
    const u = new URL(
      buildForecastUrl(
        [
          { lat: 1, lon: 2 },
          { lat: 3, lon: 4 },
        ],
        { elevations: [1568, 2000.4] },
      ),
    );
    expect(u.searchParams.get('elevation')).toBe('1568,2000');
  });

  it('has no elevation key without elevations', () => {
    expect(url.searchParams.has('elevation')).toBe(false);
  });

  it.each([[[1568]], [[1568, 2000, 2100]], [[1568, NaN]], [[1568, undefined]], [[1568, '2000']], [1568]])(
    'refuses elevations %j',
    (elevations) => {
      const build = () =>
        buildForecastUrl(
          [
            { lat: 1, lon: 2 },
            { lat: 3, lon: 4 },
          ],
          { elevations },
        );
      expect(build).toThrow(TypeError);
      expect(build).toThrow('elevations must be finite metres aligned with points');
    },
  );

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
    expect(() =>
      normalizeForecastResponse(
        Array.from({ length: 12 }, () => empty),
        12,
      ),
    ).toThrow(WeatherParseError);
  });

  it('throws WeatherParseError when one forecast of a batch is empty', () => {
    expect(() => normalizeForecastResponse([fixture, { hourly: { time: [] } }], 2)).toThrow(WeatherParseError);
  });
});

const synthDay = (date, hours, fields) => ({
  hourly: {
    time: hours.map((h) => `${date}T${String(h).padStart(2, '0')}:00`),
    ...fields,
  },
});
const SKI = [9, 10, 11, 12, 13, 14, 15, 16];

describe('summarizeDay', () => {
  const day1 = summarizeDay(fixture, '2026-12-15');
  const day2 = summarizeDay(fixture, '2026-12-16');

  it('sums snowfall over the 16:00-to-16:00 window (prev 17-23 + day 00-16)', () => {
    expect(day1.snowfallCm).toBe(2.5);
    expect(day2.snowfallCm).toBe(3.5);
  });

  it('keeps the old calendar-day sum as snowfallDayCm', () => {
    expect(day1.snowfallDayCm).toBe(3);
    expect(day2.snowfallDayCm).toBe(2);
  });

  it('counts 16:00 of the previous day for that day, 17:00 for today', () => {
    const times = ['2026-12-14T16:00', '2026-12-14T17:00', '2026-12-15T09:00'];
    const f = { hourly: { time: times, snowfall: [5, 3, 0] } };
    expect(summarizeDay(f, '2026-12-15').snowfallCm).toBe(3);
    const g = { hourly: { time: ['2026-12-15T16:00', '2026-12-15T17:00'], snowfall: [5, 3] } };
    expect(summarizeDay(g, '2026-12-15').snowfallCm).toBe(5);
  });

  it('freshSnowCm = w(D) + 0.5 w(D-1) + 0.25 w(D-2) on the fixture', () => {
    // w(15)=2.5, w(14)=2.0+4.0=6.0, w(13)=0 -> 2.5+3+0
    expect(day1.freshSnowCm).toBe(5.5);
    // w(16)=3.5, w(15)=2.5, w(14)=6.0 -> 3.5+1.25+1.5=6.25 -> 6.3
    expect(day2.freshSnowCm).toBe(6.3);
  });

  it('freshSnowCm on a synthetic 3-day forecast: 10, 20, 8 -> 22', () => {
    const time = [];
    const snowfall = [];
    for (const d of ['2026-12-10', '2026-12-11', '2026-12-12']) {
      for (let h = 0; h < 24; h += 1) {
        time.push(`${d}T${String(h).padStart(2, '0')}:00`);
        snowfall.push(0);
      }
    }
    snowfall[time.indexOf('2026-12-12T10:00')] = 10;
    snowfall[time.indexOf('2026-12-11T10:00')] = 20;
    snowfall[time.indexOf('2026-12-10T10:00')] = 8;
    expect(summarizeDay({ hourly: { time, snowfall } }, '2026-12-12').freshSnowCm).toBe(22);
  });

  it('freshSnowCm is null when today has no snowfall sample; a missing history date adds 0', () => {
    const none = synthDay('2026-12-15', SKI, { snowfall: SKI.map(() => null) });
    expect(summarizeDay(none, '2026-12-15').snowfallCm).toBeNull();
    expect(summarizeDay(none, '2026-12-15').freshSnowCm).toBeNull();
    const one = synthDay('2026-12-15', SKI, { snowfall: SKI.map(() => 2) });
    const r = summarizeDay(one, '2026-12-15');
    expect(r.snowfallCm).toBe(16);
    expect(r.freshSnowCm).toBe(16);
  });

  it('wind and gusts take the 2nd-highest ski hour', () => {
    const a = synthDay('2026-12-15', SKI, {
      wind_speed_10m: [10, 10, 10, 10, 10, 10, 10, 60],
      wind_gusts_10m: [20, 20, 20, 20, 20, 20, 80, 90],
    });
    expect(summarizeDay(a, '2026-12-15').windKmh).toBe(10);
    expect(summarizeDay(a, '2026-12-15').gustKmh).toBe(80);
    const b = synthDay('2026-12-15', SKI, { wind_speed_10m: [10, 10, 10, 10, 10, 10, 55, 60] });
    expect(summarizeDay(b, '2026-12-15').windKmh).toBe(55);
  });

  it('visibility takes the 2nd-lowest and rain the 2nd-highest ski hour', () => {
    const f = synthDay('2026-12-15', SKI, {
      visibility: [200, 8000, 8000, 8000, 8000, 8000, 8000, 8000],
      rain: [5, 0, 0, 0, 0, 0, 0, 0],
    });
    const r = summarizeDay(f, '2026-12-15');
    expect(r.visibilityM).toBe(8000);
    expect(r.rainMmH).toBe(0);
  });

  it('a single ski sample is returned as is', () => {
    const f = synthDay('2026-12-15', SKI, {
      wind_speed_10m: [null, null, null, 42, null, null, null, null],
      visibility: [null, null, null, null, 300, null, null, null],
    });
    const r = summarizeDay(f, '2026-12-15');
    expect(r.windKmh).toBe(42);
    expect(r.visibilityM).toBe(300);
  });

  it('feelsLikeC is the mean apparent temperature, gustKmh the 2nd-highest gust; null when absent', () => {
    expect(day1.feelsLikeC).toBe(-7.5);
    expect(day1.temperatureC).toBe(-4.5);
    expect(day1.gustKmh).toBe(28.8); // winds 20,18 -> 2nd highest 18 x 1.6
    const bare = synthDay('2026-12-15', SKI, { temperature_2m: SKI.map(() => -5) });
    const r = summarizeDay(bare, '2026-12-15');
    expect(r.feelsLikeC).toBeNull();
    expect(r.gustKmh).toBeNull();
    expect(r.temperatureC).toBe(-5);
  });

  it('takes the ski-hours 2nd-highest wind, ignoring a 70 km/h spike at 03:00', () => {
    expect(day1.windKmh).toBe(18);
  });

  it('takes the 2nd-lowest visibility, 2nd-highest rain, sum precipitation and mean temperature', () => {
    expect(day1.visibilityM).toBe(20000);
    expect(day1.rainMmH).toBe(0);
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

  it('rounds 0.6 + 0.7 + 0.7 (1.9999… as a float sum) to exactly 2 for the day sum', () => {
    expect(0.6 + 0.7 + 0.7).not.toBe(2);
    expect(day2.snowfallDayCm).toBe(2);
  });

  it('carries the date', () => {
    expect(day1.date).toBe('2026-12-15');
  });

  it('returns null for an absent date', () => {
    expect(summarizeDay(fixture, '2026-12-20')).toBeNull();
  });
});

describe('summarizeWeek', () => {
  it('drops the history dates and returns one entry per forecast date in order', () => {
    const week = summarizeWeek(fixture);
    expect(week.map((d) => d.date)).toEqual(['2026-12-15', '2026-12-16']);
    expect(week[0]).toEqual(summarizeDay(fixture, '2026-12-15'));
  });

  it('pastDays: 0 keeps every date', () => {
    expect(summarizeWeek(fixture, { pastDays: 0 })).toHaveLength(4);
  });
});

describe('sliceDayHours', () => {
  const at = (t) => fixture.hourly.time.indexOf(t);
  const synth = (time, over = {}) => ({
    hourly: {
      time,
      temperature_2m: time.map(() => -5),
      snowfall: time.map(() => 0),
      wind_speed_10m: time.map(() => 10),
      visibility: time.map(() => 5000),
      ...over,
    },
  });
  const dayTimes = (date, hours) => hours.map((h) => `${date}T${String(h).padStart(2, '0')}:00`);
  const allHours = Array.from({ length: 24 }, (_, i) => i);

  it('returns 10 entries 08-17 with local time keys', () => {
    const hours = sliceDayHours(fixture, '2026-12-15');
    expect(hours).toHaveLength(10);
    expect(hours.map((x) => x.hour)).toEqual([8, 9, 10, 11, 12, 13, 14, 15, 16, 17]);
    expect(hours[0].time).toBe('2026-12-15T08:00');
    expect(hours[9].time).toBe('2026-12-15T17:00');
    expect(Object.keys(hours[0]).sort()).toEqual([
      'hour',
      'snowfallCm',
      'temperatureC',
      'time',
      'visibilityM',
      'windKmh',
    ]);
  });

  it('carries the raw fixture values (no rounding)', () => {
    const hours = sliceDayHours(fixture, '2026-12-16');
    for (const [i, t] of [
      [0, '2026-12-16T08:00'],
      [4, '2026-12-16T12:00'],
      [9, '2026-12-16T17:00'],
    ]) {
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
    const f = synth(
      dayTimes(
        '2026-12-15',
        allHours.filter((x) => x !== 12),
      ),
    );
    const hours = sliceDayHours(f, '2026-12-15');
    expect(hours).toHaveLength(10);
    expect(hours[4]).toEqual({
      hour: 12,
      time: '2026-12-15T12:00',
      temperatureC: null,
      snowfallCm: null,
      windKmh: null,
      visibilityM: null,
    });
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

describe('forecastElevationOf', () => {
  it('reports mid-mountain for a resort with elevationM, rounded from the response', () => {
    expect(forecastElevationOf({ elevationM: 1568 }, { elevation: 1567.6 })).toEqual({
      m: 1568,
      basis: 'mid-mountain',
    });
  });

  it('reports the resort location for a resort without elevationM', () => {
    expect(forecastElevationOf({}, { elevation: 1097 })).toEqual({ m: 1097, basis: 'location' });
  });

  it('is null without a forecast or a finite response elevation', () => {
    expect(forecastElevationOf({ elevationM: 1568 }, null)).toBeNull();
    expect(forecastElevationOf({ elevationM: 1568 }, {})).toBeNull();
    expect(forecastElevationOf({ elevationM: 1568 }, { elevation: NaN })).toBeNull();
  });
});
