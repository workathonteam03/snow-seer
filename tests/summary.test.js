import { describe, it, expect } from 'vitest';
import { summarizeDecision } from '../src/lib/summary.js';
import { evaluateConditions } from '../src/lib/decision.js';

const day = (over = {}) => ({
  temperatureC: -5,
  snowfallCm: 5,
  windKmh: 10,
  visibilityM: 10000,
  rainMmH: 0,
  feelsLikeC: -5,
  gustKmh: 10,
  snowDepthCm: 30,
  ...over,
});

describe('summarizeDecision', () => {
  it('GO reasons → fresh snow, light winds and comfortable temperatures', () => {
    expect(summarizeDecision(evaluateConditions(day()))).toBe('Fresh snow, light winds and comfortable temperatures.');
  });

  it('NO-GO wind + light rain', () => {
    expect(summarizeDecision(evaluateConditions(day({ windKmh: 55, rainMmH: 0.5 })))).toBe(
      'Storm-force wind and light rain.',
    );
  });

  it('BASE_BARE → "No snow on the ground."', () => {
    expect(summarizeDecision({ status: 'NO-GO', reasons: [{ code: 'BASE_BARE' }] })).toBe('No snow on the ground.');
  });

  it('a bare-ground day is summarized as no snow, not as a thin base', () => {
    const text = summarizeDecision(evaluateConditions(day({ snowDepthCm: 0 })));
    expect(text).toContain('No snow on the ground');
    expect(text).not.toContain('thin snow base');
  });

  it('NOT_IDEAL snow', () => {
    expect(summarizeDecision(evaluateConditions(day({ snowfallCm: 0 })))).toBe('Little fresh snow.');
  });

  it('NOT_IDEAL temperature and snow follow the fixed order', () => {
    expect(summarizeDecision(evaluateConditions(day({ snowfallCm: 0, temperatureC: 5, feelsLikeC: 5 })))).toBe(
      'Temperatures outside the ideal range and little fresh snow.',
    );
  });

  it('INCOMPLETE_DATA phrase', () => {
    expect(summarizeDecision(evaluateConditions(day({ windKmh: null })))).toBe('Incomplete forecast data.');
  });

  it('NOT_WORTH_IT reason → "Not worth the trip."', () => {
    const worth = { code: 'NOT_WORTH_IT' };
    expect(summarizeDecision({ status: 'NO-GO', reasons: [worth] })).toBe('Not worth the trip.');
    const ideal = [
      { code: 'NOT_IDEAL', factor: 'temperature' },
      { code: 'NOT_IDEAL', factor: 'snow' },
    ];
    expect(summarizeDecision({ status: 'NO-GO', reasons: [worth, ...ideal] })).toBe(
      'Not worth the trip, temperatures outside the ideal range and little fresh snow.',
    );
  });

  it('SCORE_MODEST reason → "A modest Match Score."', () => {
    expect(summarizeDecision(evaluateConditions(day({ windKmh: 25, gustKmh: 30, snowfallCm: 3 })))).toBe(
      'A modest Match Score.',
    );
  });

  it('PARTIAL_DATA phrase → ends with "and partial data."', () => {
    const text = summarizeDecision({ status: 'GO', reasons: [{ code: 'SNOW_FRESH' }, { code: 'PARTIAL_DATA' }] });
    expect(text).toBe('Fresh snow and partial data.');
  });

  it('GUST_EXTREME → "Lift-closing gusts."', () => {
    expect(summarizeDecision({ status: 'NO-GO', reasons: [{ code: 'GUST_EXTREME' }] })).toBe('Lift-closing gusts.');
  });

  it('UNKNOWN / NO_DATA sentence', () => {
    expect(summarizeDecision(evaluateConditions(null))).toBe('No forecast data for this date.');
  });

  it('duplicate phrases removed', () => {
    const decision = {
      status: 'CAUTION',
      reasons: [
        { code: 'WIND_STRONG', factor: 'wind' },
        { code: 'WIND_STRONG', factor: 'wind' },
        { code: 'VISIBILITY_LOW', factor: 'visibility' },
      ],
    };
    expect(summarizeDecision(decision)).toBe('Strong winds and low visibility.');
  });

  it('falls back to the status sentence when no phrase applies', () => {
    expect(summarizeDecision({ status: 'GO', reasons: [] })).toBe('Good conditions for a ski day.');
    expect(summarizeDecision({ status: 'CAUTION', reasons: [{ code: 'OTHER' }] })).toBe('Skiable, but not ideal.');
  });

  it('null decision', () => {
    expect(summarizeDecision(null)).toBe('No forecast data for this date.');
    expect(summarizeDecision(undefined)).toBe('No forecast data for this date.');
  });
});
