import { describe, it, expect } from 'vitest';
import { buildWeek, findGoldenDay } from '../src/lib/goldenDay.js';
import { evaluateConditions } from '../src/lib/decision.js';

const wd = (date, score, over = {}) => ({
  date,
  status: 'GO',
  score,
  rawScore: score,
  snowfallCm: 5,
  windKmh: 10,
  powderAlarm: false,
  ...over,
});

describe('findGoldenDay', () => {
  it('the highest score wins', () => {
    const week = [wd('2026-12-15', 80), wd('2026-12-16', 92), wd('2026-12-17', 85)];
    expect(findGoldenDay(week).date).toBe('2026-12-16');
  });

  it('a score tie goes to more snow, then less wind, then the earlier date', () => {
    expect(findGoldenDay([wd('2026-12-15', 80, { snowfallCm: 3 }), wd('2026-12-16', 80, { snowfallCm: 8 })]).date).toBe(
      '2026-12-16',
    );
    expect(findGoldenDay([wd('2026-12-15', 80, { windKmh: 20 }), wd('2026-12-16', 80, { windKmh: 5 })]).date).toBe(
      '2026-12-16',
    );
    expect(findGoldenDay([wd('2026-12-16', 80), wd('2026-12-15', 80)]).date).toBe('2026-12-15');
  });

  it('two CAUTION days capped at 74: the higher rawScore is golden', () => {
    const week = [
      wd('2026-12-15', 74, { status: 'CAUTION', rawScore: 76 }),
      wd('2026-12-16', 74, { status: 'CAUTION', rawScore: 91 }),
    ];
    expect(findGoldenDay(week).date).toBe('2026-12-16');
  });

  it('null snow counts as −∞ and null wind as +∞', () => {
    expect(
      findGoldenDay([wd('2026-12-15', 80, { snowfallCm: null }), wd('2026-12-16', 80, { snowfallCm: 0 })]).date,
    ).toBe('2026-12-16');
    expect(findGoldenDay([wd('2026-12-15', 80, { windKmh: null }), wd('2026-12-16', 80, { windKmh: 60 })]).date).toBe(
      '2026-12-16',
    );
  });

  it('compares snow after round1', () => {
    // 2.04 and 1.96 both show as 2.0 cm: the tie falls through to wind.
    const week = [
      wd('2026-12-15', 80, { snowfallCm: 2.04, windKmh: 20 }),
      wd('2026-12-16', 80, { snowfallCm: 1.96, windKmh: 10 }),
    ];
    expect(findGoldenDay(week).date).toBe('2026-12-16');
  });

  it('NO-GO and UNKNOWN days are ineligible; all ineligible → null', () => {
    const week = [
      wd('2026-12-15', 44, { status: 'NO-GO' }),
      wd('2026-12-16', 20, { status: 'CAUTION' }),
      wd('2026-12-17', null, { status: 'UNKNOWN' }),
    ];
    expect(findGoldenDay(week).date).toBe('2026-12-16');
    expect(findGoldenDay([week[0], week[2]])).toBeNull();
  });

  it('empty or undefined input → null', () => {
    expect(findGoldenDay([])).toBeNull();
    expect(findGoldenDay(undefined)).toBeNull();
  });

  it('returns a day of the week and does not mutate its input', () => {
    const week = [wd('2026-12-15', 80), wd('2026-12-16', 90)];
    const copy = structuredClone(week);
    expect(findGoldenDay(week)).toBe(week[1]);
    expect(week).toEqual(copy);
  });
});

describe('buildWeek', () => {
  const days = [
    { date: '2026-12-15', temperatureC: -6, snowfallCm: 25, windKmh: 10, visibilityM: 10000, rainMmH: 0 },
    { date: '2026-12-16', temperatureC: -2, snowfallCm: 0, windKmh: 40, visibilityM: 10000, rainMmH: 0 },
  ];

  it('maps status, score and powder alarm per level, keeping the order', () => {
    for (const level of ['intermediate', 'powder']) {
      const week = buildWeek(days, level);
      expect(week.map((d) => d.date)).toEqual(['2026-12-15', '2026-12-16']);
      week.forEach((w, i) => {
        const d = evaluateConditions(days[i], level);
        expect(w).toEqual({
          date: days[i].date,
          status: d.status,
          score: d.score,
          rawScore: d.rawScore,
          snowfallCm: days[i].snowfallCm,
          windKmh: days[i].windKmh,
          powderAlarm: i === 0,
        });
      });
    }
    expect(buildWeek(days, 'powder')[1].status).toBe('NO-GO');
  });

  it('empty or missing days → []', () => {
    expect(buildWeek([], 'intermediate')).toEqual([]);
    expect(buildWeek(undefined, 'intermediate')).toEqual([]);
  });
});
