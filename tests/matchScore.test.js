import { describe, it, expect } from 'vitest';
import { matchScore, hasPowderAlarm, POWDER_CM } from '../src/lib/matchScore.js';
import { SKIER_PROFILES, SKIER_LEVELS } from '../src/lib/decision.js';

const P = SKIER_PROFILES;
const day = (over = {}) => ({ temperatureC: -6, snowfallCm: 5, windKmh: 10, visibilityM: 10000, rainMmH: 0, ...over });
const heavy = { temperatureC: -6, snowfallCm: 25, windKmh: 20, visibilityM: 5000, rainMmH: 0 };

describe('matchScore', () => {
  it('heavy-snow day: powder > intermediate > beginner, and expert > intermediate', () => {
    const s = (level) => matchScore(heavy, P[level]);
    expect(s('powder')).toBeGreaterThan(s('intermediate'));
    expect(s('intermediate')).toBeGreaterThan(s('beginner'));
    expect(s('expert')).toBeGreaterThan(s('intermediate'));
  });

  it('beginner wind penalty: 26 km/h scores lower than 25 km/h', () => {
    expect(matchScore(day({ windKmh: 26 }), P.beginner)).toBeLessThan(matchScore(day({ windKmh: 25 }), P.beginner));
  });

  it('beginner cold penalty: −9 °C scores lower than −8 °C', () => {
    expect(matchScore(day({ temperatureC: -9 }), P.beginner)).toBeLessThan(matchScore(day({ temperatureC: -8 }), P.beginner));
  });

  it('intermediate penalties start above 30 km/h and below −10 °C', () => {
    const base = day({ snowfallCm: 10 });
    expect(matchScore({ ...base, windKmh: 35 }, P.intermediate)).toBeLessThan(matchScore({ ...base, windKmh: 30 }, P.intermediate) - 2);
    expect(matchScore({ ...base, temperatureC: -12 }, P.intermediate)).toBeLessThan(matchScore({ ...base, temperatureC: -10 }, P.intermediate) - 2);
  });

  it.each(['expert', 'powder'])('%s rewards cold: −8 °C scores higher than 0 °C', (level) => {
    expect(matchScore(day({ temperatureC: -8 }), P[level])).toBeGreaterThan(matchScore(day({ temperatureC: 0 }), P[level]));
  });

  it('powder bonus: 15.1 cm scores more than 20 points above 15 cm for a Powder Chaser', () => {
    const at15 = matchScore(day({ snowfallCm: 15 }), P.powder);
    const above = matchScore(day({ snowfallCm: 15.1 }), P.powder);
    expect(above - at15).toBeGreaterThan(20);
  });

  it('is an integer in 0–100 over a grid of conditions × levels', () => {
    for (const level of SKIER_LEVELS) {
      for (const temperatureC of [-35, -12, -5, 0, 8, null])
        for (const windKmh of [0, 25, 50, 90, null])
          for (const snowfallCm of [0, 2, 15.1, 60, null])
            for (const rainMmH of [0, 2, 10, null]) {
              const s = matchScore({ temperatureC, windKmh, snowfallCm, rainMmH, visibilityM: 300 }, P[level]);
              expect(Number.isInteger(s)).toBe(true);
              expect(s).toBeGreaterThanOrEqual(0);
              expect(s).toBeLessThanOrEqual(100);
            }
    }
  });

  it('null conditions → null; all factors unknown → 0', () => {
    expect(matchScore(null, P.intermediate)).toBeNull();
    const none = { temperatureC: null, snowfallCm: null, windKmh: null, visibilityM: null, rainMmH: null };
    expect(matchScore(none, P.intermediate)).toBe(0);
  });

  it('is deterministic and does not mutate its input', () => {
    const input = day({ snowfallCm: 18 });
    const copy = structuredClone(input);
    expect(matchScore(input, P.powder)).toBe(matchScore(input, P.powder));
    expect(input).toEqual(copy);
  });
});

describe('hasPowderAlarm', () => {
  it('is strictly above 15 cm', () => {
    expect(POWDER_CM).toBe(15);
    expect(hasPowderAlarm(day({ snowfallCm: 15 }))).toBe(false);
    expect(hasPowderAlarm(day({ snowfallCm: 15.1 }))).toBe(true);
  });

  it('is false for null, NaN or missing conditions', () => {
    expect(hasPowderAlarm(day({ snowfallCm: null }))).toBe(false);
    expect(hasPowderAlarm(day({ snowfallCm: NaN }))).toBe(false);
    expect(hasPowderAlarm(null)).toBe(false);
  });
});
