import { describe, it, expect } from 'vitest';
import { assessRoadSafety, FREEZING_CODES, CHAINS_CM, BLACK_ICE_TEMP } from '../src/lib/roadSafety.js';
import { summarizeDay } from '../src/lib/weather.js';
import { forecastFixture } from './helpers/fakeFetch.js';

const DATE = '2026-12-15';

/**
 * 24 hourly samples for DATE (plus one hour of the next day): cold, dry, clear by default.
 * `hours` maps an hour index to field overrides for that hour.
 */
function forecast(hours = {}, { withCodes = true } = {}) {
  const time = Array.from({ length: 24 }, (_, i) => `${DATE}T${String(i).padStart(2, '0')}:00`).concat([
    '2026-12-16T00:00',
  ]);
  const field = (name, dflt) => time.map((_, i) => (hours[i] && name in hours[i] ? hours[i][name] : dflt));
  const hourly = {
    time,
    temperature_2m: field('temperature_2m', -8),
    snowfall: field('snowfall', 0),
    precipitation: field('precipitation', 0),
    rain: field('rain', 0),
    wind_speed_10m: field('wind_speed_10m', 5),
    visibility: field('visibility', 20000),
    snow_depth: field('snow_depth', 0.5),
  };
  if (withCodes) hourly.weather_code = field('weather_code', 3);
  return { hourly };
}

describe('assessRoadSafety – black ice', () => {
  it('exports its constants', () => {
    expect(FREEZING_CODES).toEqual([56, 57, 66, 67]);
    expect(CHAINS_CM).toBe(20);
    expect(BLACK_ICE_TEMP).toEqual({ min: -2, max: 1 });
  });

  it.each([56, 57, 66, 67])('weather code %s in one hour → black ice (freezing precipitation)', (code) => {
    const r = assessRoadSafety(forecast({ 6: { weather_code: code } }), DATE);
    expect(r.blackIce).toBe(true);
    expect(r.blackIceCause).toBe('freezing-precipitation');
    expect(r.blackIceHours).toEqual(['06:00']);
  });

  it('a non-freezing code (rain 61, snow 71) does not trigger', () => {
    expect(assessRoadSafety(forecast({ 6: { weather_code: 61 }, 7: { weather_code: 71 } }), DATE).blackIce).toBe(false);
  });

  it.each([
    [-2, 5, true],
    [1, 0.2, true],
    [-2.1, 5, false],
    [1.1, 5, false],
    [0, 0, false],
  ])('%s °C with %s mm rain in the same hour → black ice %s', (temperature_2m, rain, expected) => {
    const r = assessRoadSafety(forecast({ 3: { temperature_2m, rain } }), DATE);
    expect(r.blackIce).toBe(expected);
    expect(r.blackIceCause).toBe(expected ? 'rain-near-zero' : null);
  });

  it('rain and near-zero cold in different hours do not trigger', () => {
    const r = assessRoadSafety(forecast({ 3: { temperature_2m: 0 }, 4: { rain: 3, temperature_2m: 5 } }), DATE);
    expect(r.blackIce).toBe(false);
    expect(r.blackIceHours).toEqual([]);
  });

  it('both causes → "both", hours sorted and unique', () => {
    const r = assessRoadSafety(
      forecast({ 20: { weather_code: 66, rain: 1, temperature_2m: 0 }, 5: { rain: 1, temperature_2m: -1 } }),
      DATE,
    );
    expect(r.blackIceCause).toBe('both');
    expect(r.blackIceHours).toEqual(['05:00', '20:00']);
  });

  it('evaluates all hours of the calendar day, not only ski hours, and not the next day', () => {
    expect(assessRoadSafety(forecast({ 2: { weather_code: 56 } }), DATE).blackIce).toBe(true);
    expect(assessRoadSafety(forecast({ 24: { weather_code: 56 } }), DATE).blackIce).toBe(false);
  });

  it('a missing weather_code array does not throw and has no code trigger', () => {
    const r = assessRoadSafety(forecast({}, { withCodes: false }), DATE);
    expect(r.blackIce).toBe(false);
    const rainy = assessRoadSafety(forecast({ 3: { temperature_2m: 0, rain: 1 } }, { withCodes: false }), DATE);
    expect(rainy.blackIce).toBe(true);
  });

  it('skips non-numeric samples', () => {
    const r = assessRoadSafety(forecast({ 3: { temperature_2m: null, rain: 2 }, 4: { weather_code: null } }), DATE);
    expect(r.blackIce).toBe(false);
  });
});

describe('assessRoadSafety – snow chains', () => {
  it('19.9 cm → no chains, 20 cm → chains', () => {
    const at = (cm) => assessRoadSafety(forecast({ 4: { snowfall: cm - 10 }, 5: { snowfall: 10 } }), DATE);
    expect(at(19.9).snowChains).toBe(false);
    expect(at(20).snowChains).toBe(true);
  });

  it('chains snowfall equals summarizeDay snowfallDayCm', () => {
    const f = forecast({ 1: { snowfall: 7.3 }, 12: { snowfall: 6.6 }, 23: { snowfall: 6.2 } });
    expect(assessRoadSafety(f, DATE).snowfallCm).toBe(summarizeDay(f, DATE).snowfallDayCm);
    expect(assessRoadSafety(forecastFixture, '2026-12-16').snowfallCm).toBe(
      summarizeDay(forecastFixture, '2026-12-16').snowfallDayCm,
    );
  });
});

describe('assessRoadSafety – result and alerts', () => {
  it('a date without hours → null', () => {
    expect(assessRoadSafety(forecast(), '2026-12-20')).toBeNull();
    expect(assessRoadSafety(null, DATE)).toBeNull();
  });

  it('a safe day has no alerts', () => {
    const r = assessRoadSafety(forecast(), DATE);
    expect(r).toEqual({
      date: DATE,
      blackIce: false,
      blackIceCause: null,
      blackIceHours: [],
      snowChains: false,
      snowfallCm: 0,
      alerts: [],
    });
  });

  it('the fixture days carry no road alerts', () => {
    expect(assessRoadSafety(forecastFixture, '2026-12-15').alerts).toEqual([]);
  });

  it('titles are exact; messages name the resort area and road reports; never "required" in a title', () => {
    const r = assessRoadSafety(forecast({ 7: { weather_code: 67 }, 8: { snowfall: 25 } }), DATE);
    expect(r.alerts.map((a) => [a.code, a.level, a.title])).toEqual([
      ['ROAD_BLACK_ICE', 'danger', 'HIGH RISK OF BLACK ICE'],
      ['ROAD_SNOW_CHAINS', 'warning', 'SNOW CHAINS RECOMMENDED'],
    ]);
    for (const a of r.alerts) {
      expect(a.message).toContain('resort area');
      expect(a.message).toContain('check road reports for your route');
      expect(a.title.toLowerCase()).not.toContain('required');
    }
    expect(r.alerts[0].message).toContain('around 07:00');
    expect(r.alerts[1].message).toMatch(/^25 cm of fresh snow/);
  });

  it('is deterministic and does not mutate its input', () => {
    const f = forecast({ 7: { weather_code: 67 } });
    const copy = structuredClone(f);
    expect(assessRoadSafety(f, DATE)).toEqual(assessRoadSafety(f, DATE));
    expect(f).toEqual(copy);
  });
});
