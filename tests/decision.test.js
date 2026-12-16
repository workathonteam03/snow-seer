import { describe, it, expect } from 'vitest';
import {
  evaluateConditions,
  collectAlerts,
  statusRank,
  STATUS,
  SKIER_LEVELS,
  SKIER_PROFILES,
  DEFAULT_LEVEL,
  scoreConditions,
  statusFromScore,
  clampScoreToStatus,
  SCORE_THRESHOLDS,
  SCORE_CAPS,
} from '../src/lib/decision.js';

/** Good GO day for Intermediate unless a field is overridden. */
const day = (over = {}) => ({
  date: '2026-12-15',
  temperatureC: -5,
  snowfallCm: 5,
  windKmh: 10,
  visibilityM: 10000,
  rainMmH: 0,
  precipitationMm: 0,
  snowDepthCm: 80,
  ...over,
});

/** A perfect day for every level: deep powder, calm, cold enough for Expert. */
const perfect = (over = {}) => day({ temperatureC: -6, snowfallCm: 30, windKmh: 0, ...over });

const codes = (d) => d.reasons.map((r) => r.code);
const alertCodes = (d) => d.alerts.map((a) => a.code);
const VETOES = ['WIND_EXTREME', 'COLD_EXTREME', 'RAIN_HEAVY'];
const isVetoed = (d) => d.reasons.some((r) => VETOES.includes(r.code));

describe('evaluateConditions – spec boundaries (Intermediate)', () => {
  it('defaults to the intermediate level', () => {
    expect(DEFAULT_LEVEL).toBe('intermediate');
    expect(evaluateConditions(day()).level).toBe('intermediate');
  });

  it('a good day is GO', () => {
    expect(evaluateConditions(day()).status).toBe(STATUS.GO);
  });

  it('wind 55 → NO-GO with a WIND_EXTREME danger alert', () => {
    const d = evaluateConditions(day({ windKmh: 55 }));
    expect(d.status).toBe('NO-GO');
    const alert = d.alerts.find((a) => a.code === 'WIND_EXTREME');
    expect(alert.level).toBe('danger');
    expect(alert.title).toBe('Storm-force wind');
    expect(alert.message).toBe('Wind 55 km/h is above the 50 km/h limit');
  });

  it('−25 °C → NO-GO with a COLD_EXTREME alert', () => {
    const d = evaluateConditions(day({ temperatureC: -25 }));
    expect(d.status).toBe('NO-GO');
    expect(alertCodes(d)).toContain('COLD_EXTREME');
  });

  it('wind 50 is capped (WIND_STRONG), 50.1 is vetoed (WIND_EXTREME)', () => {
    const at50 = evaluateConditions(day({ windKmh: 50 }));
    expect(codes(at50)).toContain('WIND_STRONG');
    expect(codes(at50)).not.toContain('WIND_EXTREME');
    expect(at50.status).not.toBe('GO');
    const above = evaluateConditions(day({ windKmh: 50.1 }));
    expect(above.status).toBe('NO-GO');
    expect(codes(above)).toContain('WIND_EXTREME');
  });

  it('wind 30 is capped; 29.9 is not capped and the score decides', () => {
    expect(codes(evaluateConditions(day({ windKmh: 30 })))).toContain('WIND_STRONG');
    expect(evaluateConditions(day({ windKmh: 30 })).status).not.toBe('GO');
    const d = evaluateConditions(day({ windKmh: 29.9 }));
    expect(codes(d)).not.toContain('WIND_STRONG');
    expect(d.status).toBe(statusFromScore(d.rawScore));
  });

  it('−20 °C is not vetoed; −20.1 °C is NO-GO', () => {
    expect(codes(evaluateConditions(day({ temperatureC: -20 })))).not.toContain('COLD_EXTREME');
    const d = evaluateConditions(day({ temperatureC: -20.1 }));
    expect(d.status).toBe('NO-GO');
    expect(codes(d)).toContain('COLD_EXTREME');
  });

  it('snowfall exactly 2 → CAUTION NOT_IDEAL; 2.1 scores at least as high and is fresh snow', () => {
    const two = evaluateConditions(day({ snowfallCm: 2 }));
    expect(two.status).toBe('CAUTION');
    expect(two.reasons.find((r) => r.code === 'NOT_IDEAL').factor).toBe('snow');
    const more = evaluateConditions(day({ snowfallCm: 2.1 }));
    expect(more.rawScore).toBeGreaterThanOrEqual(two.rawScore);
    expect(more.reasons.some((r) => r.code === 'NOT_IDEAL' && r.factor === 'snow')).toBe(false);
  });

  it('temperature inside −10 … +2 gives TEMP_GOOD and a higher score than just outside', () => {
    for (const [inside, outside] of [[2, 2.1], [-10, -10.1]]) {
      const a = evaluateConditions(day({ temperatureC: inside }));
      const b = evaluateConditions(day({ temperatureC: outside }));
      expect(codes(a)).toContain('TEMP_GOOD');
      expect(codes(b)).not.toContain('TEMP_GOOD');
      expect(b.rawScore).toBeLessThanOrEqual(a.rawScore);
    }
  });

  it('rain 0.1 → CAUTION, 3.9 → CAUTION, 4.0 → NO-GO with alert', () => {
    expect(evaluateConditions(day({ rainMmH: 0.1 })).status).toBe('CAUTION');
    expect(codes(evaluateConditions(day({ rainMmH: 0.1 })))).toContain('RAIN_LIGHT');
    expect(evaluateConditions(day({ rainMmH: 3.9 })).status).toBe('CAUTION');
    const heavy = evaluateConditions(day({ rainMmH: 4.0 }));
    expect(heavy.status).toBe('NO-GO');
    expect(alertCodes(heavy)).toContain('RAIN_HEAVY');
    expect(evaluateConditions(day({ rainMmH: 0.05 })).status).toBe('GO');
  });

  it('visibility 999 → CAUTION; 1000 is not low', () => {
    const low = evaluateConditions(day({ visibilityM: 999 }));
    expect(low.status).toBe('CAUTION');
    expect(codes(low)).toContain('VISIBILITY_LOW');
    expect(codes(evaluateConditions(day({ visibilityM: 1000 })))).not.toContain('VISIBILITY_LOW');
  });

  it('a calm −5 °C day with no snow → CAUTION with a NOT_IDEAL snow reason (Clarify)', () => {
    const d = evaluateConditions(day({ snowfallCm: 0 }));
    expect(d.status).toBe('CAUTION');
    expect(codes(d)).toContain('NOT_IDEAL');
    expect(d.reasons.find((r) => r.code === 'NOT_IDEAL').factor).toBe('snow');
  });

  it('a null wind blocks GO and gives INCOMPLETE_DATA', () => {
    const d = evaluateConditions(day({ windKmh: null }));
    expect(d.status).toBe('CAUTION');
    expect(codes(d)).toContain('INCOMPLETE_DATA');
  });

  it('unknown visibility or rain does not block GO', () => {
    expect(evaluateConditions(day({ snowfallCm: 10, visibilityM: null, rainMmH: null })).status).toBe('GO');
  });

  it('null conditions → UNKNOWN with no alerts and no score', () => {
    const d = evaluateConditions(null);
    expect(d.status).toBe('UNKNOWN');
    expect(codes(d)).toEqual(['NO_DATA']);
    expect(d.alerts).toEqual([]);
    expect(d.score).toBeNull();
    expect(d.rawScore).toBeNull();
  });

  it('snowfall 35 → AVALANCHE_RISK warning, still GO', () => {
    const d = evaluateConditions(day({ snowfallCm: 35 }));
    expect(d.status).toBe('GO');
    const a = d.alerts.find((x) => x.code === 'AVALANCHE_RISK');
    expect(a.level).toBe('warning');
  });

  it('snowfall 6 with wind 35 → BLIZZARD_RISK danger', () => {
    const d = evaluateConditions(day({ snowfallCm: 6, windKmh: 35 }));
    const a = d.alerts.find((x) => x.code === 'BLIZZARD_RISK');
    expect(a.level).toBe('danger');
    expect(alertCodes(evaluateConditions(day({ snowfallCm: 4.9, windKmh: 35 })))).not.toContain('BLIZZARD_RISK');
  });

  it('an unknown level throws RangeError', () => {
    expect(() => evaluateConditions(day(), 'wizard')).toThrow(RangeError);
  });

  it('reasons carry a factor, severity and English message', () => {
    for (const c of [day(), day({ snowfallCm: 0, windKmh: 45 }), day({ windKmh: 30 })]) {
      const d = evaluateConditions(c);
      expect(d.reasons.length).toBeGreaterThan(0);
      for (const r of d.reasons) {
        expect(['wind', 'temperature', 'snow', 'rain', 'visibility', 'data', 'score']).toContain(r.factor);
        expect(['no-go', 'caution', 'go', 'info']).toContain(r.severity);
        expect(r.message.length).toBeGreaterThan(0);
      }
    }
  });

  it('is deterministic and does not mutate the input', () => {
    const input = day({ windKmh: 55 });
    const copy = structuredClone(input);
    expect(evaluateConditions(input)).toEqual(evaluateConditions(input));
    expect(input).toEqual(copy);
  });
});

// Grid for the property checks.
const TEMPS = [-30, -25, -20.1, -20, -18, -15.1, -12, -9, -5, 0, 2, 2.1, 5, null];
const WINDS = [0, 19.9, 20, 29.9, 30, 35, 35.1, 38, 40, 50, 50.1, 55.1, 60, 65.1, 70, null];
const RAINS = [0, 0.1, 3.9, 4, null];
const SNOWS = [0, 2, 2.1, 6, 15, 15.1, 35, null];

function* grid() {
  for (const temperatureC of TEMPS)
    for (const windKmh of WINDS)
      for (const rainMmH of RAINS)
        for (const snowfallCm of SNOWS) yield day({ temperatureC, windKmh, rainMmH, snowfallCm });
}

describe('evaluateConditions – invariants', () => {
  it('every vetoed NO-GO carries a danger alert; a score-only NO-GO carries NOT_WORTH_IT', () => {
    for (const level of SKIER_LEVELS) {
      for (const c of grid()) {
        const d = evaluateConditions(c, level);
        if (d.status !== STATUS.NO_GO) continue;
        if (isVetoed(d)) expect(d.alerts.some((a) => a.level === 'danger')).toBe(true);
        else expect(codes(d)[0]).toBe('NOT_WORTH_IT');
      }
    }
  });

  it('veto monotonicity: beginner ⊇ intermediate ⊇ expert, and powder ⊇ expert', () => {
    const vetoed = (c, level) => isVetoed(evaluateConditions(c, level));
    for (const c of grid()) {
      if (vetoed(c, 'expert')) {
        expect(vetoed(c, 'intermediate')).toBe(true);
        expect(vetoed(c, 'powder')).toBe(true);
      }
      if (vetoed(c, 'intermediate')) expect(vetoed(c, 'beginner')).toBe(true);
    }
  });

  it('a CAUTION cap never yields GO, at every level', () => {
    for (const level of SKIER_LEVELS) {
      for (const c of grid()) {
        const d = evaluateConditions(c, level);
        if (d.reasons.some((r) => r.severity === 'caution' && r.code !== 'NOT_IDEAL')) expect(d.status).not.toBe('GO');
      }
    }
  });
});

describe('skier levels', () => {
  it('lists four levels', () => {
    expect(SKIER_LEVELS).toEqual(['beginner', 'intermediate', 'expert', 'powder']);
    expect(Object.isFrozen(SKIER_LEVELS)).toBe(true);
  });

  it('intermediate equals the spec', () => {
    expect(SKIER_PROFILES.intermediate).toMatchObject({ idealMinTemp: -10, idealMaxTemp: 2, goMinSnow: 2, cautionWind: 30, noGoWind: 50, noGoCold: -20 });
  });

  it('expert is the former advanced profile with a cold ideal window', () => {
    expect(SKIER_PROFILES.expert).toMatchObject({ label: 'Expert', cautionWind: 40, noGoWind: 65, noGoCold: -28, idealMinTemp: -12, idealMaxTemp: -3 });
  });

  it('powder chaser has Expert limits except a 55 km/h storm-wind limit', () => {
    expect(SKIER_PROFILES.powder).toMatchObject({ label: 'Powder Chaser', noGoWind: 55, cautionWind: 40, noGoCold: -28 });
  });

  it('advanced is an unknown level', () => {
    expect(SKIER_PROFILES.advanced).toBeUndefined();
    expect(() => evaluateConditions(day(), 'advanced')).toThrow(RangeError);
    expect(() => evaluateConditions(day(), 'wizard')).toThrow(RangeError);
  });

  it('every profile and its match parameters are frozen', () => {
    for (const level of SKIER_LEVELS) {
      expect(Object.isFrozen(SKIER_PROFILES[level])).toBe(true);
      expect(Object.isFrozen(SKIER_PROFILES[level].match)).toBe(true);
    }
  });

  it('wind 38 with 20 cm → Beginner NO-GO, Intermediate CAUTION, Expert GO', () => {
    const c = day({ windKmh: 38, snowfallCm: 20 });
    expect(evaluateConditions(c, 'beginner').status).toBe('NO-GO');
    expect(evaluateConditions(c, 'intermediate').status).toBe('CAUTION');
    expect(evaluateConditions(c, 'expert').status).toBe('GO');
  });

  it('wind 40 → Expert CAUTION (its cautionWind)', () => {
    expect(evaluateConditions(day({ windKmh: 40 }), 'expert').status).toBe('CAUTION');
  });

  it('−18 °C → Beginner NO-GO by veto, Intermediate not vetoed', () => {
    const c = day({ temperatureC: -18 });
    expect(evaluateConditions(c, 'beginner').status).toBe('NO-GO');
    expect(codes(evaluateConditions(c, 'beginner'))).toContain('COLD_EXTREME');
    expect(isVetoed(evaluateConditions(c, 'intermediate'))).toBe(false);
  });

  it('the decision records the level used', () => {
    expect(evaluateConditions(day(), 'expert').level).toBe('expert');
    expect(evaluateConditions(day(), 'powder').level).toBe('powder');
  });
});

describe('Match Score status helpers', () => {
  it('statusFromScore uses 75 / 45', () => {
    expect(SCORE_THRESHOLDS).toEqual({ GO: 75, CAUTION: 45 });
    expect(statusFromScore(44)).toBe('NO-GO');
    expect(statusFromScore(45)).toBe('CAUTION');
    expect(statusFromScore(74)).toBe('CAUTION');
    expect(statusFromScore(75)).toBe('GO');
  });

  it('clampScoreToStatus caps from above only', () => {
    expect(SCORE_CAPS).toEqual({ GO: 100, CAUTION: 74, 'NO-GO': 44 });
    expect(Object.isFrozen(SCORE_CAPS)).toBe(true);
    expect(clampScoreToStatus(90, 'CAUTION')).toBe(74);
    expect(clampScoreToStatus(60, 'NO-GO')).toBe(44);
    expect(clampScoreToStatus(80, 'GO')).toBe(80);
    expect(clampScoreToStatus(20, 'CAUTION')).toBe(20);
    expect(clampScoreToStatus(null, 'GO')).toBeNull();
    expect(clampScoreToStatus(50, 'UNKNOWN')).toBeNull();
  });
});

describe('hybrid status', () => {
  it('veto beats a perfect score: Powder Chaser at 60 km/h + 30 cm → NO-GO, score ≤ 44', () => {
    const c = perfect({ windKmh: 60 });
    const d = evaluateConditions(c, 'powder');
    expect(d.status).toBe('NO-GO');
    expect(codes(d)).toContain('WIND_EXTREME');
    expect(d.score).toBeLessThanOrEqual(44);
    // Expert's limit is 65 km/h, so the same day is only capped.
    expect(evaluateConditions(c, 'expert').status).toBe('CAUTION');
  });

  it('cold and heavy-rain vetoes → NO-GO even with 30 cm of snow', () => {
    expect(evaluateConditions(perfect({ temperatureC: -30 }), 'powder').status).toBe('NO-GO');
    expect(evaluateConditions(perfect({ rainMmH: 4 }), 'powder').status).toBe('NO-GO');
  });

  it.each([
    ['WIND_STRONG', { windKmh: 41 }],
    ['RAIN_LIGHT', { rainMmH: 0.5 }],
    ['VISIBILITY_LOW', { visibilityM: 500 }],
  ])('%s caps a perfect Expert day at CAUTION with score ≤ 74', (code, over) => {
    const c = perfect(over);
    const d = evaluateConditions(c, 'expert');
    expect(d.rawScore).toBeGreaterThanOrEqual(75);
    expect(d.status).toBe('CAUTION');
    expect(codes(d)).toContain(code);
    expect(d.score).toBeLessThanOrEqual(74);
  });

  it('low-score NO-GO is not a safety alert (powder, 0 cm, −2 °C, 30 km/h)', () => {
    const d = evaluateConditions(day({ snowfallCm: 0, temperatureC: -2, windKmh: 30 }), 'powder');
    expect(d.status).toBe('NO-GO');
    expect(codes(d)[0]).toBe('NOT_WORTH_IT');
    expect(d.reasons[0].message).toContain('not worth the trip');
    expect(d.alerts).toEqual([]);
  });

  it.each(['temperatureC', 'snowfallCm', 'windKmh'])('missing %s → CAUTION with INCOMPLETE_DATA', (field) => {
    const d = evaluateConditions(perfect({ [field]: null }), 'expert');
    expect(d.status).toBe('CAUTION');
    expect(codes(d)).toContain('INCOMPLETE_DATA');
  });

  it('a modest score without any other reason → CAUTION with SCORE_MODEST', () => {
    // Intermediate, 20 km/h: every factor is fine but the score lands between 45 and 74.
    const d = evaluateConditions(day({ windKmh: 20, snowfallCm: 3 }));
    expect(d.status).toBe('CAUTION');
    expect(codes(d)).toEqual(['SCORE_MODEST']);
    expect(d.reasons[0].message).toBe(`Match Score ${d.rawScore} is below 75`);
  });

  it('the decision carries score and rawScore; scoreConditions equals decision.score', () => {
    for (const level of SKIER_LEVELS) {
      for (const c of [day(), perfect({ windKmh: 41 }), day({ windKmh: 55 })]) {
        const d = evaluateConditions(c, level);
        expect(Number.isInteger(d.rawScore)).toBe(true);
        expect(d.score).toBe(clampScoreToStatus(d.rawScore, d.status));
        expect(scoreConditions(c, level)).toBe(d.score);
      }
    }
  });
});

describe('statusRank', () => {
  it('orders NO-GO > CAUTION > GO > UNKNOWN', () => {
    expect(statusRank('NO-GO')).toBe(3);
    expect(statusRank('CAUTION')).toBe(2);
    expect(statusRank('GO')).toBe(1);
    expect(statusRank('UNKNOWN')).toBe(0);
  });
});

describe('collectAlerts', () => {
  it('orders danger before warning, then by resort name, and tags each alert with its resort', () => {
    const rows = [
      { resort: { id: 'z', name: 'Zugspitze' }, decision: evaluateConditions(day({ windKmh: 55, snowfallCm: 3 })) },
      { resort: { id: 'a', name: 'Axamer Lizum' }, decision: evaluateConditions(day({ snowfallCm: 35 })) },
      { resort: { id: 'b', name: 'Brandnertal' }, decision: evaluateConditions(day({ temperatureC: -25 })) },
      { resort: { id: 'c', name: 'Calm' }, decision: evaluateConditions(day()) },
      { resort: { id: 'n', name: 'No data' }, decision: evaluateConditions(null) },
    ];
    const alerts = collectAlerts(rows);
    expect(alerts.map((a) => [a.level, a.resortName, a.code])).toEqual([
      ['danger', 'Brandnertal', 'COLD_EXTREME'],
      ['danger', 'Zugspitze', 'WIND_EXTREME'],
      ['warning', 'Axamer Lizum', 'AVALANCHE_RISK'],
    ]);
    expect(alerts[0].resortId).toBe('b');
  });

  it('returns [] when no row has alerts', () => {
    expect(collectAlerts([])).toEqual([]);
  });
});

describe('scoreConditions', () => {
  it('GO default day → integer in [75,100]', () => {
    const s = scoreConditions(day());
    expect(Number.isInteger(s)).toBe(true);
    expect(s).toBeGreaterThanOrEqual(75);
    expect(s).toBeLessThanOrEqual(100);
  });

  it('a capped CAUTION stays ≤ 74 and a vetoed NO-GO ≤ 44', () => {
    expect(scoreConditions(perfect({ visibilityM: 999 }))).toBeLessThanOrEqual(74);
    const noGo = perfect({ temperatureC: -20.1 });
    expect(evaluateConditions(noGo).status).toBe('NO-GO');
    expect(scoreConditions(noGo)).toBeLessThanOrEqual(44);
  });

  it('null conditions → null', () => {
    expect(scoreConditions(null)).toBeNull();
    expect(scoreConditions(undefined, 'beginner')).toBeNull();
  });

  it('all-null conditions → CAUTION with score 0 (no quality data)', () => {
    const c = { temperatureC: null, snowfallCm: null, windKmh: null, visibilityM: null, rainMmH: null };
    expect(evaluateConditions(c).status).toBe('CAUTION');
    expect(scoreConditions(c)).toBe(0);
  });

  it('a missing factor renormalises the weights (no visibility stays close)', () => {
    const full = scoreConditions(day({ visibilityM: 10000 }));
    const noVis = scoreConditions(day({ visibilityM: null }));
    expect(noVis).toBeLessThanOrEqual(full);
    expect(full - noVis).toBeLessThanOrEqual(5);
  });

  it('more fresh snow → higher or equal score', () => {
    const scores = [3, 6, 10, 15, 20, 30].map((snowfallCm) => scoreConditions(day({ snowfallCm })));
    for (let i = 1; i < scores.length; i++) expect(scores[i]).toBeGreaterThanOrEqual(scores[i - 1]);
    expect(scores.at(-1)).toBeGreaterThan(scores[0]);
  });

  it('the level changes the score (beginner wind 25 is capped)', () => {
    const c = day({ windKmh: 25, snowfallCm: 10 });
    expect(evaluateConditions(c, 'intermediate').status).toBe('GO');
    expect(evaluateConditions(c, 'beginner').status).toBe('CAUTION');
    expect(scoreConditions(c, 'beginner')).toBeLessThan(scoreConditions(c, 'intermediate'));
  });

  it('an unknown level throws RangeError', () => {
    expect(() => scoreConditions(day(), 'wizard')).toThrow(RangeError);
  });

  it('is deterministic and does not mutate', () => {
    const input = day({ windKmh: 33 });
    const copy = structuredClone(input);
    expect(scoreConditions(input)).toBe(scoreConditions(input));
    expect(input).toEqual(copy);
  });

  it('score never exceeds its status cap, for a grid of conditions × all levels', () => {
    for (const level of SKIER_LEVELS) {
      for (const c of grid()) {
        const { status, score } = evaluateConditions(c, level);
        expect(Number.isInteger(score)).toBe(true);
        expect(score).toBeGreaterThanOrEqual(0);
        expect(score).toBeLessThanOrEqual(SCORE_CAPS[status]);
      }
    }
  });
});
