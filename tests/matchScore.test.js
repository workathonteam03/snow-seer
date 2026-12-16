import { describe, it, expect } from 'vitest';
import { matchScore, matchFactors, hasPowderAlarm, snowFactor, POWDER_CM, NEUTRAL } from '../src/lib/matchScore.js';
import { SKIER_PROFILES, SKIER_LEVELS } from '../src/lib/decision.js';

const P = SKIER_PROFILES;
/** A calm, in-window day with every optional value known; overrides replace fields. */
const day = (over = {}) => ({
  temperatureC: -6,
  feelsLikeC: -6,
  snowfallCm: 5,
  freshSnowCm: 5,
  snowDepthCm: 60,
  windKmh: 10,
  gustKmh: 20,
  visibilityM: 10000,
  rainMmH: 0,
  precipitationMm: 0,
  ...over,
});
const score = (c, level = 'intermediate') => matchScore(c, P[level]);

describe('matchScore', () => {
  it('snow-hungry levels weigh a snowless day harder: powder < expert < intermediate < beginner', () => {
    const dry = day({ snowfallCm: 0, freshSnowCm: 0, snowDepthCm: null });
    const s = (level) => score(dry, level);
    expect(s('powder')).toBeLessThan(s('expert'));
    expect(s('expert')).toBeLessThan(s('intermediate'));
    expect(s('intermediate')).toBeLessThan(s('beginner'));
  });

  it('wind plateaus up to comfortWind (Intermediate 20 km/h) and drops above it', () => {
    const s = (windKmh) => score(day({ windKmh }));
    expect(s(0)).toBe(s(10));
    expect(s(10)).toBe(s(20));
    expect(s(21)).toBeLessThan(s(20));
  });

  it('temperature plateaus over the ideal window (feels-like −10 … +2 °C) and drops outside', () => {
    const s = (feelsLikeC) => score(day({ feelsLikeC }));
    expect(s(-10)).toBe(s(-4));
    expect(s(-4)).toBe(s(2));
    expect(s(-11)).toBeLessThan(s(-10));
    expect(s(3)).toBeLessThan(s(2));
  });

  it('has no penalty term: Beginner loses < 10 points between 25 and 26 km/h', () => {
    const d = (windKmh) => score(day({ windKmh }), 'beginner');
    expect(d(25) - d(26)).toBeGreaterThanOrEqual(0);
    expect(d(25) - d(26)).toBeLessThan(10);
  });

  it.each(SKIER_LEVELS)('%s: diminishing returns, and fresh snow is capped at the avalanche limit', (level) => {
    const s = (cm) => score(day({ snowfallCm: cm, freshSnowCm: cm, snowDepthCm: null }), level);
    expect(s(10) - s(0)).toBeGreaterThan(s(20) - s(10));
    expect(s(30)).toBe(s(40));
    expect(s(40)).toBe(s(60));
  });

  it.each(SKIER_LEVELS)('%s: a deep base scores higher than a thin one with no fresh snow', (level) => {
    const s = (snowDepthCm) => score(day({ snowfallCm: 0, freshSnowCm: 0, snowDepthCm }), level);
    expect(s(120)).toBeGreaterThan(s(30));
  });

  it('a missing depth equals the fresh-only factor; fresh falls back to snowfallCm', () => {
    const p = P.intermediate;
    const c = day({ snowDepthCm: null, freshSnowCm: 6 });
    expect(snowFactor(c, p)).toBeCloseTo(1 - Math.exp(-6 / p.match.freshK), 10);
    expect(snowFactor(day({ snowDepthCm: null, freshSnowCm: null, snowfallCm: 6 }), p)).toBeCloseTo(
      1 - Math.exp(-6 / p.match.freshK),
      10,
    );
    expect(snowFactor(day({ snowfallCm: null, freshSnowCm: null, snowDepthCm: 50 }), p)).toBe(0.5);
    expect(snowFactor(day({ snowfallCm: null, freshSnowCm: null, snowDepthCm: null }), p)).toBeNull();
  });

  it.each([
    ['visibilityM', 'vis'],
    ['gustKmh', 'gust'],
    ['rainMmH', 'rain'],
  ])('a missing %s scores neutral 0.5 for an otherwise perfect day', (field, weight) => {
    expect(NEUTRAL).toBe(0.5);
    for (const level of SKIER_LEVELS) {
      const perfect = day({
        snowfallCm: 30,
        freshSnowCm: 30,
        snowDepthCm: 200,
        windKmh: 0,
        gustKmh: 0,
        feelsLikeC: -6,
        temperatureC: -6,
        rainMmH: 0,
        visibilityM: 10000,
      });
      const w = P[level].match.weights;
      const sum = Object.values(w).reduce((a, b) => a + b, 0);
      // snow factor of this day is not exactly 1; compare against the score with the optional value at 0.5-equivalent.
      const full = score(perfect, level);
      const missing = score({ ...perfect, [field]: null }, level);
      const snowF = snowFactor(perfect, P[level]);
      const expected = Math.round((100 * (sum - w[weight] - w.snow + w.snow * snowF + w[weight] * 0.5)) / sum);
      expect(missing).toBe(expected);
      expect(missing).toBeLessThanOrEqual(full);
    }
  });

  it('uses feels-like over air temperature: −20 scores lower than −8; null feels-like falls back to air', () => {
    expect(score(day({ feelsLikeC: -20 }))).toBeLessThan(score(day({ feelsLikeC: -8 })));
    expect(score(day({ feelsLikeC: null, temperatureC: -20 }))).toBe(
      score(day({ feelsLikeC: -20, temperatureC: -20 })),
    );
  });

  it('null conditions → null; all core factors unknown → 0', () => {
    expect(matchScore(null, P.intermediate)).toBeNull();
    const none = {
      temperatureC: null,
      feelsLikeC: null,
      snowfallCm: null,
      freshSnowCm: null,
      snowDepthCm: null,
      windKmh: null,
      gustKmh: null,
      visibilityM: 10000,
      rainMmH: 0,
    };
    expect(matchScore(none, P.intermediate)).toBe(0);
  });

  it('is an integer in 0–100 over a grid of conditions × levels', () => {
    for (const level of SKIER_LEVELS) {
      for (const feelsLikeC of [-40, -12, -5, 0, 8, null])
        for (const windKmh of [0, 25, 50, 90, null])
          for (const freshSnowCm of [0, 2, 15.1, 60, null])
            for (const gustKmh of [0, 70, 150, null])
              for (const snowDepthCm of [0, 50, 300, null]) {
                const s = matchScore(
                  {
                    temperatureC: feelsLikeC,
                    feelsLikeC,
                    windKmh,
                    freshSnowCm,
                    snowfallCm: freshSnowCm,
                    gustKmh,
                    snowDepthCm,
                    rainMmH: 10,
                    visibilityM: 300,
                  },
                  P[level],
                );
                expect(Number.isInteger(s)).toBe(true);
                expect(s).toBeGreaterThanOrEqual(0);
                expect(s).toBeLessThanOrEqual(100);
              }
    }
  });

  it('is deterministic and does not mutate its input', () => {
    const input = day({ snowfallCm: 18 });
    const copy = structuredClone(input);
    expect(score(input, 'powder')).toBe(score(input, 'powder'));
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

describe('matchFactors', () => {
  const recombine = ({ totalWeight, parts }) =>
    parts.length
      ? Math.min(
          100,
          Math.max(0, Math.round((100 * parts.reduce((sum, x) => sum + x.weight * x.factor, 0)) / totalWeight)),
        )
      : 0;

  it('reproduces matchScore for every level over a grid of conditions', () => {
    const grid = [];
    for (const windKmh of [0, 18, 25, 33, 48, 60, null]) {
      for (const temperatureC of [-25, -12, -6, 4, null]) {
        for (const snowfallCm of [0, 3, 12, 40, null]) {
          for (const rainMmH of [0, 0.5, 5, null]) {
            grid.push(
              day({
                windKmh,
                temperatureC,
                feelsLikeC: temperatureC === null ? null : temperatureC - 3,
                snowfallCm,
                freshSnowCm: snowfallCm,
                rainMmH,
                visibilityM: rainMmH === null ? null : 800,
              }),
            );
          }
        }
      }
    }
    for (const level of SKIER_LEVELS) {
      for (const c of grid) expect(recombine(matchFactors(c, P[level]))).toBe(matchScore(c, P[level]));
    }
  });

  it('missing optional factors are neutral and known:false', () => {
    const { parts } = matchFactors(day({ visibilityM: null, rainMmH: undefined, gustKmh: NaN }), P.intermediate);
    for (const key of ['vis', 'rain', 'gust']) {
      expect(parts.find((x) => x.key === key)).toMatchObject({ factor: NEUTRAL, known: false });
    }
    expect(parts.find((x) => x.key === 'snow').known).toBe(true);
    expect(parts.map((x) => x.key)).toEqual(['snow', 'wind', 'temp', 'vis', 'rain', 'gust']);
  });

  it('no core factor gives empty parts', () => {
    const none = day({
      snowfallCm: null,
      freshSnowCm: null,
      snowDepthCm: null,
      windKmh: null,
      temperatureC: null,
      feelsLikeC: null,
    });
    expect(matchFactors(none, P.intermediate).parts).toEqual([]);
    expect(matchScore(none, P.intermediate)).toBe(0);
  });

  it('null conditions gives null', () => {
    expect(matchFactors(null, P.intermediate)).toBeNull();
  });
});
