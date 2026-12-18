import { describe, it, expect } from 'vitest';
import { buildScoreHint, HINT_TITLE, HINT_NOTE, LEVEL_DIFFICULTIES } from '../src/lib/scoreHint.js';
import { evaluateConditions, SKIER_PROFILES, SKIER_LEVELS } from '../src/lib/decision.js';
import { SAFETY_DISCLAIMER } from '../src/config.js';

const resort = { id: 'r1', name: 'Alpendorf', country: 'AT', lifts: 12, runs: 34 };

/** A calm, in-window intermediate GO day; the 24 h snowfall is the fresh-snow value. */
const day = (over = {}) => ({
  temperatureC: -6,
  feelsLikeC: -6,
  snowfallCm: 12,
  freshSnowCm: null,
  snowDepthCm: 60,
  windKmh: 10,
  gustKmh: 20,
  visibilityM: 10000,
  rainMmH: 0,
  ...over,
});

/** Only the named values are known; everything else is missing. */
const only = (over) => ({
  temperatureC: null,
  feelsLikeC: null,
  snowfallCm: null,
  freshSnowCm: null,
  snowDepthCm: null,
  windKmh: null,
  gustKmh: null,
  visibilityM: null,
  rainMmH: null,
  ...over,
});

function hint(conditions, { level = 'intermediate', profile = null, road = null, res = resort } = {}) {
  const decision = evaluateConditions(conditions, level);
  return { decision, hint: buildScoreHint({ resort: res, profile, conditions, decision, level, road }) };
}

const factorText = (h, key) => h.factors.find((f) => f.key === key)?.text;

describe('buildScoreHint verdict', () => {
  it.each([
    ['GO', day()],
    ['MAYBE', day({ windKmh: 45 })],
    ['NO-GO', day({ windKmh: 60 })],
  ])('%s verdict carries the label, the displayed score and the level', (label, conditions) => {
    const { decision, hint: h } = hint(conditions);
    expect(h.title).toBe(HINT_TITLE);
    expect(h.verdict.label).toBe(label);
    expect(h.verdict.score).toBe(decision.score);
    expect(h.verdict.text).toBe(`${label} · ${decision.score}/100 for Intermediate`);
    // verdict.status is the internal code; every user-facing string must use the label.
    expect(JSON.stringify(h, (k, v) => (k === 'status' ? undefined : v))).not.toMatch(/caution/i);
  });

  it('UNKNOWN: no forecast gives the "no score" verdict, no factors and a NO_DATA hold-back', () => {
    const { hint: h } = hint(null);
    expect(h.verdict.text).toBe('UNKNOWN · no score for Intermediate (no forecast)');
    expect(h.verdict.score).toBeNull();
    expect(h.factors).toEqual([]);
    expect(h.holdBack).toEqual([{ code: 'NO_DATA', text: 'No forecast data for this date.' }]);
  });

  it('never throws on a null decision, resort or level', () => {
    const h = buildScoreHint({
      resort: null,
      profile: null,
      conditions: null,
      decision: null,
      level: undefined,
      road: null,
    });
    expect(h.verdict.text).toBe('UNKNOWN · no score for Intermediate (no forecast)');
    expect(h.context).toEqual([]);
    const odd = buildScoreHint({
      resort,
      profile: null,
      conditions: day(),
      decision: evaluateConditions(day()),
      level: 'yeti',
      road: null,
    });
    expect(odd.verdict.levelLabel).toBe('Intermediate');
  });
});

describe('buildScoreHint safety', () => {
  it('lists decision and road alerts, danger before warning', () => {
    const road = {
      blackIce: true,
      snowChains: true,
      alerts: [
        {
          code: 'ROAD_BLACK_ICE',
          level: 'danger',
          title: 'HIGH RISK OF BLACK ICE',
          message: 'Ice on the access road.',
        },
        { code: 'ROAD_SNOW_CHAINS', level: 'warning', title: 'SNOW CHAINS RECOMMENDED', message: 'Carry chains.' },
      ],
    };
    const { hint: h } = hint(day({ snowfallCm: 35, windKmh: 60, rainMmH: 5 }), { road });
    const codes = h.safety.map((a) => a.code);
    expect(codes).toEqual(
      expect.arrayContaining(['AVALANCHE_RISK', 'RAIN_HEAVY', 'WIND_EXTREME', 'ROAD_BLACK_ICE', 'ROAD_SNOW_CHAINS']),
    );
    const levels = h.safety.map((a) => a.level);
    expect(levels.lastIndexOf('danger')).toBeLessThan(levels.indexOf('warning'));
    expect(h.safety.find((a) => a.code === 'ROAD_SNOW_CHAINS').text).toBe('SNOW CHAINS RECOMMENDED: Carry chains.');
  });

  it('no alerts gives an empty safety list', () => {
    expect(hint(day()).hint.safety).toEqual([]);
  });
});

describe('buildScoreHint factors', () => {
  it('shows 2–4 known factors ordered by their pull on the score', () => {
    const { hint: h } = hint(day({ windKmh: 45, visibilityM: null, gustKmh: null }));
    expect(h.factors.length).toBeGreaterThanOrEqual(2);
    expect(h.factors.length).toBeLessThanOrEqual(4);
    const pulls = h.factors.map((f) => Math.abs(f.pull));
    expect(pulls).toEqual([...pulls].sort((a, b) => b - a));
    expect(h.factors.map((f) => f.key)).not.toContain('vis');
    expect(h.factors.map((f) => f.key)).not.toContain('gust');
  });

  it('pins the example wording', () => {
    const { hint: h } = hint(day({ snowDepthCm: null, windKmh: 45 }));
    expect(factorText(h, 'snow')).toBe('Fresh snow 12 cm in 24 h – good (more than 2 cm)');
    expect(factorText(h, 'wind')).toBe('Wind up to 45 km/h – limits the score to MAYBE (from 30 km/h)');
  });

  it('names the 3-day value and the base', () => {
    const { hint: h } = hint(only({ snowfallCm: 1, freshSnowCm: 1.5, snowDepthCm: 15 }));
    expect(factorText(h, 'snow')).toBe(
      'Fresh snow 1.5 cm (3-day weighted), base 15 cm – little (2 cm or less); thin base limits the score to MAYBE (below 20 cm)',
    );
    const solid = hint(only({ snowfallCm: 4, snowDepthCm: 80 })).hint;
    expect(factorText(solid, 'snow')).toBe(
      'Fresh snow 4 cm in 24 h, base 80 cm – good (more than 2 cm); solid base (from 50 cm)',
    );
  });

  it('applies the thresholds of the chosen level', () => {
    const c = only({ windKmh: 35 });
    expect(factorText(hint(c).hint, 'wind')).toBe('Wind up to 35 km/h – limits the score to MAYBE (from 30 km/h)');
    expect(factorText(hint(c, { level: 'expert' }).hint, 'wind')).toBe(
      'Wind up to 35 km/h – breezy (calm up to 25 km/h)',
    );
    expect(factorText(hint(only({ windKmh: 20 }), { level: 'expert' }).hint, 'wind')).toBe(
      'Wind up to 20 km/h – calm (up to 25 km/h)',
    );
  });

  it('words temperature, rain, visibility and gusts', () => {
    expect(factorText(hint(only({ temperatureC: -25 })).hint, 'temp')).toBe(
      'Temperature -25 °C – rules out the day (below -20 °C)',
    );
    expect(factorText(hint(only({ temperatureC: 0, feelsLikeC: -4 })).hint, 'temp')).toBe(
      'Feels like -4 °C – ideal (-10 … 2 °C)',
    );
    expect(factorText(hint(only({ temperatureC: 8, feelsLikeC: 6 })).hint, 'temp')).toBe(
      'Feels like 6 °C – outside the ideal -10 … 2 °C',
    );
    expect(factorText(hint(only({ windKmh: 0, rainMmH: 0 })).hint, 'rain')).toBe('Rain 0 mm/h – dry (below 0.1 mm/h)');
    expect(factorText(hint(only({ windKmh: 0, visibilityM: 400 })).hint, 'vis')).toBe(
      'Visibility 400 m – limits the score to MAYBE (below 1000 m)',
    );
    expect(factorText(hint(only({ windKmh: 0, gustKmh: 90 })).hint, 'gust')).toBe(
      'Gusts up to 90 km/h – rules out the day (above 80 km/h)',
    );
  });

  // Invariant I1: the hint never contradicts the decision at the rule boundaries.
  const MAYBE = 'limits the score to MAYBE';
  const OUT = 'rules out the day';
  const CASES = (p) => [
    ['wind', only({ windKmh: p.cautionWind }), 'WIND_STRONG', 'WIND_EXTREME'],
    ['wind', only({ windKmh: p.noGoWind }), 'WIND_STRONG', 'WIND_EXTREME'],
    ['wind', only({ windKmh: p.noGoWind + 1 }), 'WIND_STRONG', 'WIND_EXTREME'],
    ['wind', only({ windKmh: p.cautionWind - 1 }), 'WIND_STRONG', 'WIND_EXTREME'],
    ['rain', only({ windKmh: 0, rainMmH: p.lightRain }), 'RAIN_LIGHT', 'RAIN_HEAVY'],
    ['rain', only({ windKmh: 0, rainMmH: p.heavyRain }), 'RAIN_LIGHT', 'RAIN_HEAVY'],
    ['rain', only({ windKmh: 0, rainMmH: 0.05 }), 'RAIN_LIGHT', 'RAIN_HEAVY'],
    ['vis', only({ windKmh: 0, visibilityM: p.lowVisibility - 1 }), 'VISIBILITY_LOW', null],
    ['vis', only({ windKmh: 0, visibilityM: p.lowVisibility }), 'VISIBILITY_LOW', null],
    ['gust', only({ windKmh: 0, gustKmh: p.cautionGust }), 'GUST_STRONG', 'GUST_EXTREME'],
    ['gust', only({ windKmh: 0, gustKmh: p.noGoGust + 1 }), 'GUST_STRONG', 'GUST_EXTREME'],
    ['temp', only({ temperatureC: p.noGoCold - 1 }), null, 'COLD_EXTREME'],
    ['temp', only({ temperatureC: p.noGoCold }), null, 'COLD_EXTREME'],
    ['snow', only({ snowDepthCm: p.thinBaseCm - 1 }), 'BASE_THIN', null],
    ['snow', only({ snowDepthCm: p.thinBaseCm }), 'BASE_THIN', null],
    ['snow', only({ snowDepthCm: p.bareBaseCm - 0.1 }), 'BASE_THIN', 'BASE_BARE'],
    ['snow', only({ snowDepthCm: p.bareBaseCm }), 'BASE_THIN', 'BASE_BARE'],
    ['snow', only({ snowfallCm: p.goMinSnow }), 'BASE_THIN', null],
    ['snow', only({ snowfallCm: p.goMinSnow + 0.1 }), 'BASE_THIN', null],
  ];

  it.each(SKIER_LEVELS)('agrees with the decision at every boundary (%s)', (level) => {
    for (const [key, conditions, capCode, vetoCode] of CASES(SKIER_PROFILES[level])) {
      const { decision, hint: h } = hint(conditions, { level });
      const text = factorText(h, key);
      expect(text, `${level} ${key} ${JSON.stringify(conditions)}`).toBeDefined();
      const codes = decision.reasons.map((r) => r.code);
      expect(text.includes(MAYBE)).toBe(capCode !== null && codes.includes(capCode));
      expect(text.includes(OUT)).toBe(vetoCode !== null && codes.includes(vetoCode));
    }
  });

  it('the fresh-snow verdict flips exactly where the decision does', () => {
    for (const level of SKIER_LEVELS) {
      const p = SKIER_PROFILES[level];
      for (const snow of [p.goMinSnow, p.goMinSnow + 0.1]) {
        const { decision, hint: h } = hint(only({ snowfallCm: snow }), { level });
        const notIdeal = decision.reasons.some((r) => r.code === 'NOT_IDEAL' && r.factor === 'snow');
        expect(factorText(h, 'snow').includes('– good')).toBe(!notIdeal);
      }
    }
  });
});

describe('buildScoreHint hold-back', () => {
  it('lists the bare-ground veto with "rules out the day"', () => {
    // No fresh snow, so the snow factor is among the ones shown.
    const { hint: h } = hint(day({ snowDepthCm: 0, snowfallCm: 0 }));
    expect(h.holdBack.map((x) => x.text)).toContain(
      'Snow depth 0 cm is below 5 cm – bare ground, not skiable – rules out the day (NO-GO)',
    );
    expect(factorText(h, 'snow')).toContain('bare ground rules out the day (below 5 cm)');
    expect(factorText(h, 'snow')).not.toContain('limits the score to MAYBE');
  });

  it('lists a cap reason with its score effect', () => {
    const { hint: h } = hint(day({ windKmh: 45 }));
    expect(h.holdBack.map((x) => x.text)).toContain(
      'Wind 45 km/h is between 30 and 50 km/h – limits the score to MAYBE',
    );
  });

  it('says when a GO score is capped at MAYBE', () => {
    const { decision, hint: h } = hint(day({ visibilityM: 900 }));
    expect(decision.status).toBe('CAUTION');
    expect(decision.rawScore).toBeGreaterThan(decision.score);
    expect(h.holdBack.map((x) => x.text)).toContain(
      `Match Score ${decision.rawScore} is capped at 74 while the status is MAYBE`,
    );
  });

  it('lists a veto with "rules out the day"', () => {
    const { hint: h } = hint(day({ windKmh: 60 }));
    expect(h.holdBack.map((x) => x.text)).toContain(
      'Wind 60 km/h is above the 50 km/h limit – rules out the day (NO-GO)',
    );
  });

  it('a clean GO holds nothing back', () => {
    const { decision, hint: h } = hint(day());
    expect(decision.status).toBe('GO');
    expect(h.holdBack).toEqual([]);
  });
});

describe('buildScoreHint context', () => {
  const profile = {
    minElevationM: 1200,
    maxElevationM: 2400,
    runsKm: { novice: 10, easy: 20, intermediate: 45, advanced: 20, expert: 5 },
  };

  it('gives elevation, size and run-mix lines from a full profile', () => {
    expect(hint(day(), { profile }).hint.context).toEqual([
      'Elevation 1,200–2,400 m (1,200 m vertical)',
      'Size: 12 lifts · 34 runs · 100 km of runs',
      '45 % of the run km are intermediate – a good fit for Intermediate',
    ]);
  });

  it('gives no lines without profile or resort facts', () => {
    const bare = { id: 'x', name: 'Bare' };
    expect(hint(day(), { res: bare }).hint.context).toEqual([]);
    const empty = { minElevationM: null, maxElevationM: 2000, runsKm: { easy: 0 }, runs: {} };
    const h = hint(day(), { res: bare, profile: empty }).hint;
    expect(h.context).toEqual([]);
    expect(JSON.stringify(h)).not.toMatch(/undefined|NaN/);
  });

  it('keeps the facts-only size line when the profile is missing', () => {
    expect(hint(day()).hint.context).toEqual(['Size: 12 lifts · 34 runs']);
  });

  it('maps each level to its difficulties and fit band', () => {
    expect(hint(day(), { profile, level: 'beginner' }).hint.context[2]).toBe(
      '30 % of the run km are beginner or easy – a good fit for Beginner',
    );
    expect(hint(day(), { profile, level: 'expert' }).hint.context[2]).toBe(
      '25 % of the run km are advanced or expert or extreme – a partial fit for Expert',
    );
    const mix = { runsKm: { intermediate: 80, expert: 5, freeride: 10, other: 5 } };
    expect(hint(day(), { profile: mix, level: 'powder' }).hint.context[1]).toBe(
      '15 % of the run km are advanced or expert or freeride or extreme – a partial fit for Powder Chaser',
    );
    const few = { runs: { intermediate: 95, extreme: 5 } };
    expect(hint(day(), { profile: few, level: 'expert' }).hint.context[1]).toBe(
      '5 % of the runs are advanced or expert or extreme – little for Expert',
    );
    expect(LEVEL_DIFFICULTIES.powder).toEqual(['advanced', 'expert', 'freeride', 'extreme']);
    expect(Object.isFrozen(LEVEL_DIFFICULTIES)).toBe(true);
  });
});

describe('buildScoreHint name, closing and purity', () => {
  it('uses the English display name, never the original one', () => {
    const res = { ...resort, name: 'Niseko', originalName: 'ニセコ' };
    const h = hint(day(), { res }).hint;
    expect(h.resortName).toBe('Niseko');
    expect(JSON.stringify(h)).not.toContain('ニセコ');
  });

  it('closes with the safety disclaimer and the no-AI note', () => {
    const h = hint(day()).hint;
    expect(h.closing).toBe(SAFETY_DISCLAIMER);
    expect(h.note).toBe(HINT_NOTE);
    expect(HINT_NOTE).toBe('Based on the forecast and resort data. No AI.');
  });

  it('is pure: same input, same output, inputs untouched', () => {
    const conditions = day({ windKmh: 45 });
    const input = {
      resort,
      profile: { minElevationM: 1000, maxElevationM: 2000, runs: { easy: 3 } },
      conditions,
      decision: evaluateConditions(conditions, 'intermediate'),
      level: 'intermediate',
      road: { alerts: [{ code: 'ROAD_SNOW_CHAINS', level: 'warning', title: 'T', message: 'M' }] },
    };
    const before = structuredClone(input);
    expect(buildScoreHint(input)).toEqual(buildScoreHint(input));
    expect(input).toEqual(before);
  });
});
