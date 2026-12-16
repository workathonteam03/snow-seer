import { describe, it, expect } from 'vitest';
import { evaluateConditions } from '../src/lib/decision.js';

// Calibration: realistic days must land in the right status per level.
// Levels: B = beginner, I = intermediate, E = expert, P = powder chaser.
const LEVELS = { B: 'beginner', I: 'intermediate', E: 'expert', P: 'powder' };

/** The intermediate reference day; every scenario overrides what it needs. */
const ref = (over = {}) => ({
  date: '2026-12-15',
  temperatureC: -5,
  feelsLikeC: -8,
  snowfallCm: 10,
  snowfallDayCm: 10,
  freshSnowCm: 10,
  snowDepthCm: 80,
  windKmh: 15,
  gustKmh: 30,
  visibilityM: 10000,
  rainMmH: 0,
  precipitationMm: 0,
  ...over,
});

/** "Rest perfect": inside every level's comfort band, decent fresh snow, deep enough base. */
const perfect = (over = {}) =>
  ref({
    temperatureC: -5,
    feelsLikeC: -8,
    snowfallCm: 10,
    snowfallDayCm: 10,
    freshSnowCm: 10,
    snowDepthCm: 80,
    windKmh: 10,
    gustKmh: 20,
    visibilityM: 20000,
    ...over,
  });

const run = (c, key) => evaluateConditions(c, LEVELS[key]);
const statuses = (c) => Object.fromEntries(Object.keys(LEVELS).map((k) => [k, run(c, k).status]));
const codes = (d) => [...d.reasons.map((r) => r.code), ...d.alerts.map((a) => a.code)];

describe('calibration scenarios', () => {
  it('reference day is GO for Intermediate with a high score', () => {
    const d = run(ref(), 'I');
    expect(d.status).toBe('GO');
    expect(d.rawScore).toBeGreaterThanOrEqual(80);
  });

  it('bluebird after a storm is GO for every level', () => {
    const c = ref({
      snowfallCm: 0,
      snowfallDayCm: 0,
      freshSnowCm: 15,
      snowDepthCm: 110,
      temperatureC: -6,
      feelsLikeC: -9,
      windKmh: 10,
      gustKmh: 20,
      visibilityM: 20000,
    });
    expect(statuses(c)).toEqual({ B: 'GO', I: 'GO', E: 'GO', P: 'GO' });
  });

  it('dry deep base: GO for B and I, CAUTION for E and P', () => {
    const c = ref({
      snowfallCm: 0,
      snowfallDayCm: 0,
      freshSnowCm: 0,
      snowDepthCm: 150,
      temperatureC: -4,
      feelsLikeC: -6,
      windKmh: 10,
      gustKmh: 20,
      visibilityM: 20000,
    });
    expect(statuses(c)).toEqual({ B: 'GO', I: 'GO', E: 'CAUTION', P: 'CAUTION' });
    expect(run(c, 'P').rawScore).toBeGreaterThanOrEqual(60);
  });

  it('powder day: GO for P with avalanche alert, GO for E', () => {
    const c = ref({
      snowfallCm: 30,
      snowfallDayCm: 30,
      freshSnowCm: 30,
      snowDepthCm: 120,
      temperatureC: -8,
      feelsLikeC: -12,
      windKmh: 10,
      gustKmh: 30,
      visibilityM: 4000,
    });
    const p = run(c, 'P');
    expect(p.status).toBe('GO');
    expect(p.alerts.map((a) => a.code)).toContain('AVALANCHE_RISK');
    expect(run(c, 'E').status).toBe('GO');
  });

  const rainy = (rain) =>
    ref({
      rainMmH: rain,
      temperatureC: 3,
      feelsLikeC: 1,
      snowfallCm: 0,
      snowfallDayCm: 0,
      freshSnowCm: 0,
      snowDepthCm: 80,
      windKmh: 15,
      visibilityM: 3000,
    });

  it('light rain is CAUTION with RAIN_LIGHT at every level', () => {
    for (const k of Object.keys(LEVELS)) {
      const d = run(rainy(2.0), k);
      expect(d.status, k).toBe('CAUTION');
      expect(codes(d), k).toContain('RAIN_LIGHT');
    }
  });

  it('heavy rain is NO-GO at every level', () => {
    expect(statuses(rainy(4.0))).toEqual({ B: 'NO-GO', I: 'NO-GO', E: 'NO-GO', P: 'NO-GO' });
  });

  it('windy summit: B NO-GO (WIND_EXTREME), others CAUTION', () => {
    const c = ref({ windKmh: 45, gustKmh: 70 });
    expect(run(c, 'B').status).toBe('NO-GO');
    expect(codes(run(c, 'B'))).toContain('WIND_EXTREME');
    for (const k of ['I', 'E', 'P']) expect(run(c, k).status, k).toBe('CAUTION');
  });

  it('gusty: B and I NO-GO (GUST_EXTREME), E CAUTION (GUST_STRONG)', () => {
    const c = perfect({ windKmh: 15, gustKmh: 85 });
    for (const k of ['B', 'I']) {
      expect(run(c, k).status, k).toBe('NO-GO');
      expect(codes(run(c, k)), k).toContain('GUST_EXTREME');
    }
    expect(run(c, 'E').status).toBe('CAUTION');
    expect(codes(run(c, 'E'))).toContain('GUST_STRONG');
  });

  it('deep cold: B and I NO-GO (COLD_EXTREME), E and P CAUTION', () => {
    const c = ref({ temperatureC: -22, feelsLikeC: -30 });
    for (const k of ['B', 'I']) {
      expect(run(c, k).status, k).toBe('NO-GO');
      expect(codes(run(c, k)), k).toContain('COLD_EXTREME');
    }
    for (const k of ['E', 'P']) expect(run(c, k).status, k).toBe('CAUTION');
  });

  it('cold but not vetoed: Intermediate CAUTION with a score below 75', () => {
    const d = run(ref({ temperatureC: -15, feelsLikeC: -24 }), 'I');
    expect(d.status).toBe('CAUTION');
    expect(d.rawScore).toBeLessThan(75);
  });

  it('thin base is CAUTION with BASE_THIN at every level', () => {
    const c = perfect({ snowDepthCm: 15, freshSnowCm: 10 });
    for (const k of Object.keys(LEVELS)) {
      const d = run(c, k);
      expect(d.status, k).toBe('CAUTION');
      expect(codes(d), k).toContain('BASE_THIN');
    }
  });

  it('bare ground is NO-GO with BASE_BARE at every level', () => {
    const c = perfect({ snowDepthCm: 0 });
    for (const k of Object.keys(LEVELS)) {
      const d = run(c, k);
      expect(d.status, k).toBe('NO-GO');
      expect(codes(d), k).toContain('BASE_BARE');
    }
  });

  it('missing visibility keeps GO but is flagged partial', () => {
    const d = run(ref({ visibilityM: null }), 'I');
    expect(d.status).toBe('GO');
    expect(d.confidence).toBe('partial');
    expect(d.reasons.at(-1).code).toBe('PARTIAL_DATA');
  });

  it('missing depth is scored from fresh snow only and flagged partial', () => {
    const d = run(ref({ snowDepthCm: null }), 'I');
    expect(d.confidence).toBe('partial');
    expect(d.status).toBe('GO');
  });
});
