import { describe, it, expect } from 'vitest';
import { buildMockExplanation, buildSnowSurePayload, extractAnswer } from '../src/lib/explain.js';
import { evaluateConditions } from '../src/lib/decision.js';

const conditions = {
  date: '2026-12-17',
  temperatureC: -4.5,
  snowfallCm: 6.2,
  windKmh: 35,
  visibilityM: 800,
  rainMmH: 0,
  precipitationMm: 1.2,
  snowDepthCm: 92,
};
const resort = { id: 'r1', name: 'Nordkette', lat: 47.3075, lon: 11.3797, distanceKm: 4.3 };
const input = (over = {}) => {
  const c = { ...conditions, ...(over.conditions ?? {}) };
  return { resort: over.resort ?? resort, date: '2026-12-17', conditions: c, decision: evaluateConditions(c, over.level ?? 'intermediate'), ...(over.extra ?? {}) };
};
const road = (blackIce, snowChains) => ({ date: '2026-12-17', blackIce, blackIceCause: blackIce ? 'freezing-precipitation' : null, blackIceHours: blackIce ? ['07:00'] : [], snowChains, snowfallCm: 6.2, alerts: [] });
const powderDay = { temperatureC: -8, snowfallCm: 20, windKmh: 10, visibilityM: 10000, rainMmH: 0 };

describe('buildMockExplanation', () => {
  it('contains the status, the resort, every reason message and the snow depth', () => {
    const inp = input();
    const md = buildMockExplanation(inp);
    expect(md).toMatch(/^### 🟡 CAUTION – Nordkette \(Thu 17 Dec\)/);
    for (const r of inp.decision.reasons) expect(md).toContain(r.message);
    expect(md).toContain('**Why this is a CAUTION:**');
    expect(md).toContain('workable for your Intermediate level');
    expect(md).toContain('No road-safety data – check road reports for your route.');
    expect(md).toContain('**Snow:**');
    expect(md).toContain('**Conditions:**');
    expect(md).not.toMatch(/wind up to|visibility down to|rain up to/);
    expect(md).toContain('92');
    expect(md).toContain('Intermediate');
  });

  it('GO for an Expert with 20 cm: fresh powder, optimal for the level, roads look safe, powder alarm', () => {
    const inp = input({ conditions: powderDay, level: 'expert', extra: { road: road(false, false) } });
    expect(inp.decision.status).toBe('GO');
    const md = buildMockExplanation(inp);
    expect(md).toMatch(/^### 🟢 GO – Nordkette \(Thu 17 Dec\)/);
    expect(md).toContain('**Why this is a GO:**');
    expect(md).toContain('20 cm fresh powder');
    expect(md).toContain(`Match Score ${inp.decision.score}/100 – optimal for your Expert level`);
    expect(md).toContain('Roads look safe, but check road reports for your route.');
    expect(md).toContain('❄️ POWDER ALARM: more than 15 cm of fresh snow.');
  });

  it('fresh snow (not powder) below the alarm; powderAlarm can be passed explicitly', () => {
    expect(buildMockExplanation(input())).toContain('6.2 cm fresh snow');
    expect(buildMockExplanation(input())).not.toContain('POWDER ALARM');
    expect(buildMockExplanation(input({ extra: { powderAlarm: true } }))).toContain('6.2 cm fresh powder');
  });

  it('a black-ice road and a chains road are named', () => {
    expect(buildMockExplanation(input({ extra: { road: road(true, false) } }))).toContain('Roads: HIGH RISK OF BLACK ICE in the resort area – check road reports for your route.');
    expect(buildMockExplanation(input({ extra: { road: road(false, true) } }))).toContain('Roads: SNOW CHAINS RECOMMENDED in the resort area – check road reports for your route.');
  });

  it('a score-only NO-GO says not worth the trip; the NO-GO tip points to the golden ski day', () => {
    const inp = input({ conditions: { temperatureC: 3, snowfallCm: 0, windKmh: 55, visibilityM: 3000 }, level: 'powder' });
    const md = buildMockExplanation(inp);
    expect(md).toContain('**Why this is a NO-GO:**');
    expect(md).toContain(`Match Score ${inp.decision.score}/100 – not worth the trip for your Powder Chaser level`);
    expect(md).toContain('GOLDEN SKI DAY in the 7-day outlook');
  });

  it('says "unknown" for a null snow depth', () => {
    expect(buildMockExplanation(input({ conditions: { snowDepthCm: null } }))).toMatch(/snow depth unknown/i);
  });

  it('is deterministic', () => {
    expect(buildMockExplanation(input())).toBe(buildMockExplanation(input()));
  });

  it('escapes markdown and HTML characters in the resort name', () => {
    const md = buildMockExplanation(input({ resort: { ...resort, name: '*Bold* <script>' } }));
    expect(md).toContain('\\*Bold\\* \\<script\\>');
    expect(md).not.toContain('<script>');
  });

  it('handles null conditions (no data)', () => {
    const md = buildMockExplanation({ resort, date: '2026-12-17', conditions: null, decision: evaluateConditions(null) });
    expect(md).toContain('UNKNOWN');
    expect(md).toContain('unknown');
  });
});

describe('buildSnowSurePayload', () => {
  it('carries the question, resort, weather, snow depth and recommendation', () => {
    const inp = input();
    const p = buildSnowSurePayload(inp);
    expect(p.question).toBe('Is Nordkette worth skiing on 2026-12-17? Explain the snow quality.');
    expect(p.context.resort).toEqual({ name: 'Nordkette', lat: 47.3075, lon: 11.3797 });
    expect(p.context.date).toBe('2026-12-17');
    expect(p.context.weather).toEqual({ temperatureC: -4.5, snowfallCm: 6.2, windKmh: 35, visibilityM: 800, rainMmH: 0, precipitationMm: 1.2 });
    expect(p.context.snowDepthCm).toBe(92);
    expect(p.context.recommendation.status).toBe('CAUTION');
    expect(p.context.recommendation.level).toBe('intermediate');
    expect(p.context.recommendation.reasons).toEqual(inp.decision.reasons.map((r) => r.message));
    expect(p.context.recommendation.levelLabel).toBe('Intermediate');
    expect(p.context.recommendation.matchScore).toBe(inp.decision.score);
    expect(p.context.powderAlarm).toBe(false);
    expect(p.context.roadSafety).toBeNull();
  });

  it('carries the powder alarm and the road flags', () => {
    const p = buildSnowSurePayload(input({ conditions: powderDay, level: 'expert', extra: { road: road(true, false) } }));
    expect(p.context.recommendation.levelLabel).toBe('Expert');
    expect(p.context.powderAlarm).toBe(true);
    expect(p.context.roadSafety).toEqual({ blackIce: true, snowChains: false });
    expect(p.context.weather).toEqual({ temperatureC: -8, snowfallCm: 20, windKmh: 10, visibilityM: 10000, rainMmH: 0, precipitationMm: 1.2 });
  });
});

describe('extractAnswer', () => {
  it.each([
    [{ answer: 'a' }, 'a'],
    [{ markdown: 'm' }, 'm'],
    [{ response: 'r' }, 'r'],
    [{ text: 't' }, 't'],
    [{ data: { answer: 'd' } }, 'd'],
    [{ answer: '  ', text: 't' }, 't'],
  ])('%j → %s', (json, expected) => {
    expect(extractAnswer(json)).toBe(expected);
  });

  it.each([[{}], [null], ['plain'], [{ answer: 42 }], [{ data: null }]])('%j → null', (json) => {
    expect(extractAnswer(json)).toBeNull();
  });
});
