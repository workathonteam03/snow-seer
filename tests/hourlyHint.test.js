import { describe, it, expect } from 'vitest';
import { deriveHourlyHint, HINT_PRIORITY } from '../src/lib/hourlyHint.js';

const HOURS = [8, 9, 10, 11, 12, 13, 14, 15, 16, 17];
const KEY = { temp: 'temperatureC', snow: 'snowfallCm', wind: 'windKmh', vis: 'visibilityM' };

/**
 * Ten calm samples (08-17): -5 °C, no snow, 10 km/h, 10 km. `over` maps a short key to a function
 * of the hour that returns the value (or to an array of 10 values).
 */
function hours(over = {}) {
  return HOURS.map((hour, i) => {
    const s = {
      hour,
      time: `2026-12-15T${String(hour).padStart(2, '0')}:00`,
      temperatureC: -5,
      snowfallCm: 0,
      windKmh: 10,
      visibilityM: 10000,
    };
    for (const [k, v] of Object.entries(over)) s[KEY[k]] = Array.isArray(v) ? v[i] : v(hour);
    return s;
  });
}
const from = (h0, bad, good) => (hour) => (hour >= h0 ? bad : good);
const until = (h0, bad, good) => (hour) => (hour < h0 ? bad : good);

describe('deriveHourlyHint', () => {
  it('has the safety-first priority', () => {
    expect(HINT_PRIORITY).toEqual(['wind', 'visibility', 'snow', 'temperature']);
  });

  it.each([
    ['null', null],
    ['empty', []],
    [
      'all null',
      HOURS.map((hour) => ({ hour, time: '', temperatureC: null, snowfallCm: null, windKmh: null, visibilityM: null })),
    ],
  ])('nodata for %s', (_name, input) => {
    expect(deriveHourlyHint(input, 'intermediate')).toEqual({
      factor: null,
      kind: 'nodata',
      hour: null,
      text: 'No hourly forecast for this day.',
    });
  });

  it('calm data gives the steady-conditions sentence', () => {
    expect(deriveHourlyHint(hours(), 'intermediate')).toEqual({
      factor: null,
      kind: 'calm',
      hour: null,
      text: 'Steady conditions from 08:00 to 17:00.',
    });
  });

  describe('wind', () => {
    it('onset: calm 08-13, 35 km/h from 14:00', () => {
      const hint = deriveHourlyHint(hours({ wind: from(14, 35, 10) }), 'intermediate');
      expect(hint).toMatchObject({ factor: 'wind', kind: 'onset', hour: 14 });
      expect(hint.text).toBe('Wind picks up after 13:00 (up to 35 km/h; Intermediate limit 30).');
    });

    it('onset peak is the rounded max over the bad hours', () => {
      const hint = deriveHourlyHint(hours({ wind: [10, 10, 10, 10, 10, 10, 31.2, 44.6, 38, 33] }), 'intermediate');
      expect(hint.text).toBe('Wind picks up after 13:00 (up to 45 km/h; Intermediate limit 30).');
    });

    it('clears', () => {
      const hint = deriveHourlyHint(hours({ wind: until(11, 40, 10) }), 'intermediate');
      expect(hint).toMatchObject({ factor: 'wind', kind: 'clears', hour: 11, text: 'Wind eases by 11:00.' });
    });

    it('persists: bad, then good, then bad again', () => {
      const hint = deriveHourlyHint(hours({ wind: [40, 40, 10, 10, 10, 36, 42, 38, 40, 40] }), 'intermediate');
      expect(hint).toMatchObject({
        factor: 'wind',
        kind: 'persists',
        hour: 13,
        text: 'Wind stays strong into the afternoon (up to 42 km/h).',
      });
    });

    it('steady', () => {
      const hint = deriveHourlyHint(hours({ wind: () => 33 }), 'intermediate');
      expect(hint).toEqual({
        factor: 'wind',
        kind: 'steady',
        hour: null,
        text: 'Strong wind all day (up to 33 km/h; Intermediate limit 30).',
      });
    });

    it('no-go variant above noGoWind', () => {
      const hint = deriveHourlyHint(hours({ wind: from(14, 55, 10) }), 'intermediate');
      expect(hint.text).toBe('Wind picks up after 13:00 (up to 55 km/h; above the 50 km/h Intermediate limit).');
    });

    it('exactly noGoWind is not the no-go variant (engine uses >)', () => {
      const hint = deriveHourlyHint(hours({ wind: from(14, 50, 10) }), 'intermediate');
      expect(hint.text).toContain('Intermediate limit 30');
    });

    it('boundary: exactly cautionWind (30) is bad, 29.9 is not', () => {
      expect(deriveHourlyHint(hours({ wind: from(14, 30, 10) }), 'intermediate')).toMatchObject({
        factor: 'wind',
        kind: 'onset',
        hour: 14,
      });
      expect(deriveHourlyHint(hours({ wind: from(14, 29.9, 10) }), 'intermediate').kind).toBe('calm');
    });
  });

  describe('visibility', () => {
    it('drops below 1 km', () => {
      const hint = deriveHourlyHint(hours({ vis: from(15, 400, 10000) }), 'intermediate');
      expect(hint).toMatchObject({
        factor: 'visibility',
        kind: 'onset',
        hour: 15,
        text: 'Visibility drops below 1 km after 14:00.',
      });
    });

    it('clears by', () => {
      const hint = deriveHourlyHint(hours({ vis: until(10, 300, 8000) }), 'intermediate');
      expect(hint).toMatchObject({
        factor: 'visibility',
        kind: 'clears',
        hour: 10,
        text: 'Visibility clears by 10:00.',
      });
    });

    it('persists and steady', () => {
      expect(
        deriveHourlyHint(hours({ vis: [500, 8000, 8000, 500, 500, 500, 500, 500, 500, 500] }), 'intermediate').text,
      ).toBe('Poor visibility returns from 11:00.');
      expect(deriveHourlyHint(hours({ vis: () => 200 }), 'intermediate').text).toBe('Visibility below 1 km all day.');
    });

    it('exactly 1000 m is not bad (engine uses <)', () => {
      expect(deriveHourlyHint(hours({ vis: from(15, 1000, 10000) }), 'intermediate').kind).toBe('calm');
      expect(deriveHourlyHint(hours({ vis: from(15, 999, 10000) }), 'intermediate').factor).toBe('visibility');
    });
  });

  describe('snow', () => {
    it('stops by 11:00 when snowing 08-10', () => {
      const hint = deriveHourlyHint(hours({ snow: until(11, 0.8, 0) }), 'intermediate');
      expect(hint).toMatchObject({ factor: 'snow', kind: 'clears', hour: 11, text: 'Snow stops by 11:00.' });
    });

    it('a null gap between snowing and 0 is not the stop hour', () => {
      const snow = [0.8, 0.8, 0.8, null, 0, 0, 0, 0, 0, 0];
      expect(deriveHourlyHint(hours({ snow }), 'intermediate')).toMatchObject({
        kind: 'clears',
        hour: 12,
        text: 'Snow stops by 12:00.',
      });
    });

    it('starts, with the rounded sum by 17:00', () => {
      // 0.1 + 0.2 sums to 0.30000000000000004 in this order, so the 0.1 rounding is exercised.
      expect(0.1 + 0.2).not.toBe(0.3);
      const snow = [0, 0, 0, 0, 0, 0, 0, 0, 0.1, 0.2];
      expect(deriveHourlyHint(hours({ snow }), 'intermediate')).toMatchObject({
        kind: 'onset',
        hour: 16,
        text: 'Snow starts after 15:00 (0.3 cm by 17:00).',
      });
    });

    it('steady and persists', () => {
      expect(deriveHourlyHint(hours({ snow: () => 0.5 }), 'intermediate').text).toBe(
        'Snowing all day (5 cm from 08:00 to 17:00).',
      );
      expect(deriveHourlyHint(hours({ snow: [1, 0, 0, 0, 1, 1, 1, 1, 1, 1] }), 'intermediate').text).toBe(
        'Snow showers return from 12:00.',
      );
    });
  });

  describe('temperature', () => {
    it('warm onset', () => {
      const hint = deriveHourlyHint(hours({ temp: from(13, 4, -2) }), 'intermediate');
      expect(hint).toMatchObject({
        factor: 'temperature',
        kind: 'onset',
        hour: 13,
        text: 'Warms above 2 °C after 12:00 - softer snow later.',
      });
    });

    it('cold onset', () => {
      expect(deriveHourlyHint(hours({ temp: from(16, -22, -10) }), 'intermediate').text).toBe(
        'Turns colder than -20 °C after 15:00.',
      );
    });

    it('cold clears', () => {
      const hint = deriveHourlyHint(hours({ temp: until(10, -24, -12) }), 'intermediate');
      expect(hint).toMatchObject({
        factor: 'temperature',
        kind: 'clears',
        hour: 10,
        text: 'Colder than -20 °C until 10:00.',
      });
    });

    it('warm clears, persists and steady', () => {
      expect(deriveHourlyHint(hours({ temp: until(12, 3, 0) }), 'intermediate').text).toBe(
        'Cools below 2 °C by 12:00.',
      );
      expect(deriveHourlyHint(hours({ temp: [3, 0, 0, 3, 3, 3, 3, 3, 3, 3] }), 'intermediate').text).toBe(
        'Temperatures leave the Intermediate range again from 11:00.',
      );
      expect(deriveHourlyHint(hours({ temp: () => 5 }), 'intermediate').text).toBe('Above 2 °C all day.');
      expect(deriveHourlyHint(hours({ temp: () => -30 }), 'intermediate').text).toBe('Colder than -20 °C all day.');
    });
  });

  describe('priority (safety first)', () => {
    it('wind onset beats a snow stop', () => {
      expect(deriveHourlyHint(hours({ wind: from(14, 35, 10), snow: until(11, 1, 0) }), 'intermediate').factor).toBe(
        'wind',
      );
    });
    it('visibility drop beats a snow stop', () => {
      expect(deriveHourlyHint(hours({ vis: from(14, 500, 9000), snow: until(11, 1, 0) }), 'intermediate').factor).toBe(
        'visibility',
      );
    });
    it('snow beats temperature', () => {
      expect(deriveHourlyHint(hours({ snow: until(11, 1, 0), temp: from(13, 4, -2) }), 'intermediate').factor).toBe(
        'snow',
      );
    });
  });

  it('the level changes the hint: 25 km/h from 14:00 is a wind onset for beginners only', () => {
    const data = hours({ wind: from(14, 25, 10), snow: until(11, 1, 0) });
    expect(deriveHourlyHint(data, 'beginner')).toMatchObject({ factor: 'wind', kind: 'onset', hour: 14 });
    expect(deriveHourlyHint(data, 'beginner').text).toContain('Beginner limit 20');
    expect(deriveHourlyHint(data, 'intermediate').factor).toBe('snow');
    expect(deriveHourlyHint(hours({ wind: from(14, 25, 10) }), 'intermediate').kind).toBe('calm');
  });

  it('null hours are never bad and never good: all-null wind falls through to snow', () => {
    const hint = deriveHourlyHint(hours({ wind: () => null, snow: until(11, 1, 0) }), 'intermediate');
    expect(hint.factor).toBe('snow');
  });

  it('a null hour inside a bad run does not split it into a clear', () => {
    const wind = [40, 40, null, 40, 40, 40, 40, 40, 40, 40];
    expect(deriveHourlyHint(hours({ wind }), 'intermediate')).toMatchObject({
      factor: 'wind',
      kind: 'steady',
      hour: null,
    });
  });

  it('throws RangeError for an unknown level', () => {
    expect(() => deriveHourlyHint(hours(), 'pro')).toThrow(RangeError);
    expect(() => deriveHourlyHint(hours(), 'pro')).toThrow('Unknown skier level: pro');
  });
});
