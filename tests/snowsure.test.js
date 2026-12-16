import { describe, it, expect } from 'vitest';
import { askSnowSure } from '../src/api/snowsure.js';
import { evaluateConditions } from '../src/lib/decision.js';
import { routedFetch, jsonResponse } from './helpers/fakeFetch.js';

const conditions = {
  date: '2026-12-17',
  temperatureC: -4.5,
  snowfallCm: 6.2,
  windKmh: 10,
  visibilityM: 8000,
  rainMmH: 0,
  precipitationMm: 1.2,
  snowDepthCm: 92,
};
const input = {
  resort: { id: 'r1', name: 'Nordkette', lat: 47.3075, lon: 11.3797 },
  date: '2026-12-17',
  conditions,
  decision: evaluateConditions(conditions),
};

const expectMock = (res) => {
  expect(res.source).toBe('mock');
  expect(res.markdown).toContain('Nordkette');
};

describe('askSnowSure', () => {
  it('without a key answers from the mock engine and never calls fetch', async () => {
    const fetchImpl = routedFetch({});
    const res = await askSnowSure(input, { fetchImpl });
    expectMock(res);
    expect(res.note).toBe('Local explanation engine – no SnowSure API key configured');
    expect(fetchImpl.calls).toHaveLength(0);
    expect((await askSnowSure(input, { apiKey: '', fetchImpl })).source).toBe('mock');
    expect(fetchImpl.calls).toHaveLength(0);
  });

  it('with a key and a 200 {answer} → source snowsure, sends the Authorization header and payload', async () => {
    const fetchImpl = routedFetch({ snowsure: () => jsonResponse({ answer: '**Great** powder.' }) });
    const res = await askSnowSure(input, { apiKey: 'demo-key', fetchImpl });
    expect(res).toEqual({ source: 'snowsure', markdown: '**Great** powder.', note: 'Answer from SnowSure AI' });
    const { url, init } = fetchImpl.calls[0];
    expect(url).toBe('https://www.snowsure.ai/api/v1/ask');
    expect(init.method).toBe('POST');
    expect(init.headers.Authorization).toBe('Bearer demo-key');
    expect(init.headers['Content-Type']).toBe('application/json');
    const body = JSON.parse(init.body);
    expect(body.context.snowDepthCm).toBe(92);
    expect(body.context.recommendation.matchScore).toBe(input.decision.score);
    expect(body.context.powderAlarm).toBe(false);
    expect(body.context.roadSafety).toBeNull();
  });

  it('asks about the English name, not the original name', async () => {
    const fetchImpl = routedFetch({ snowsure: () => jsonResponse({ answer: 'ok' }) });
    const named = { ...input, resort: { ...input.resort, name: 'Uyazy-Tau', originalName: 'Уязы-Тау' } };
    await askSnowSure(named, { apiKey: 'k', fetchImpl });
    const body = JSON.parse(fetchImpl.calls[0].init.body);
    expect(body.question).toBe('Is Uyazy-Tau worth skiing on 2026-12-17? Explain the snow quality.');
    expect(body.context.resort.name).toBe('Uyazy-Tau');
    expect(fetchImpl.calls[0].init.body).not.toContain('Уязы-Тау');
    expect((await askSnowSure(named, { fetchImpl })).markdown).toContain('Uyazy-Tau');
  });

  it('a 401 → mock with the reason in the note', async () => {
    const res = await askSnowSure(input, { apiKey: 'k', fetchImpl: routedFetch({ snowsure: () => jsonResponse('no', 401) }) });
    expectMock(res);
    expect(res.note).toBe('SnowSure unavailable (HTTP 401) – local explanation engine');
  });

  it('a network error (e.g. CORS) → mock with the reason', async () => {
    const fetchImpl = routedFetch({
      snowsure: () => {
        throw new TypeError('Failed to fetch');
      },
    });
    const res = await askSnowSure(input, { apiKey: 'k', fetchImpl });
    expectMock(res);
    expect(res.note).toBe('SnowSure unavailable (network error) – local explanation engine');
  });

  it('an unusable body {} → mock', async () => {
    const res = await askSnowSure(input, { apiKey: 'k', fetchImpl: routedFetch({ snowsure: () => jsonResponse({}) }) });
    expectMock(res);
    expect(res.note).toBe('SnowSure unavailable (no answer in response) – local explanation engine');
  });

  it('never rejects, even when the input breaks the payload builder', async () => {
    const res = await askSnowSure({ ...input, resort: null }, { apiKey: 'k', fetchImpl: routedFetch({}) });
    expect(res.source).toBe('mock');
    expect(res.markdown.length).toBeGreaterThan(0);
  });

  it('never rejects when the options are null', async () => {
    const res = await askSnowSure(input, null);
    expect(res.source).toBe('mock');
  });
});
