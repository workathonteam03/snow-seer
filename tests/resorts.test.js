import { describe, it, expect, vi, afterEach } from 'vitest';
import { createSkiAreasLoader, loadResorts } from '../src/services/resorts.js';
import { OVERPASS_TIMEOUT_MS, OVERPASS_URLS } from '../src/config.js';
import { routedFetch, jsonResponse, overpassFixture, hang } from './helpers/fakeFetch.js';

const INNSBRUCK = { lat: 47.2692, lon: 11.4041 };
const MUNICH = { lat: 48.137, lon: 11.575 };
const noDataset = async () => [];

const nearbyAreas = [
  { id: 'a-far', name: 'Far Away', lat: 49.07, lon: 11.4 }, // ~200 km north
  { id: 'a-patsch', name: 'Patscherkofel', lat: 47.2089, lon: 11.4608 },
  { id: 'a-nord', name: 'Nordkette', lat: 47.3075, lon: 11.3797 },
  { id: 'a-axams', name: 'Axamer Lizum', lat: 47.195, lon: 11.3017 },
];

afterEach(() => {
  vi.useRealTimers();
});

describe('loadResorts — OpenSkiMap dataset', () => {
  it('answers from the dataset without any network call, nearest first, far areas excluded', async () => {
    const fetchImpl = routedFetch({});
    const res = await loadResorts(INNSBRUCK, { fetchImpl, loadSkiAreas: async () => nearbyAreas });
    expect(res.source).toBe('openskimap');
    expect(res.notice).toBeNull();
    expect(res.resorts.map((r) => r.id)).toEqual(['a-nord', 'a-patsch', 'a-axams']);
    expect(res.resorts.every((r) => r.source === 'openskimap' && Number.isFinite(r.distanceKm))).toBe(true);
    expect(fetchImpl.calls).toHaveLength(0);
  });

  it.each([
    ['Innsbruck', INNSBRUCK],
    ['Munich', MUNICH],
  ])('the bundled dataset answers for %s with no fetch', async (_name, origin) => {
    const fetchImpl = routedFetch({});
    const res = await loadResorts(origin, { fetchImpl });
    expect(res.source).toBe('openskimap');
    expect(res.notice).toBeNull();
    expect(res.resorts.length).toBeGreaterThanOrEqual(1);
    expect(res.resorts.length).toBeLessThanOrEqual(12);
    expect(fetchImpl.calls).toHaveLength(0);
  });

  it("Innsbruck's dataset list contains Nordkette or Patscherkofel", async () => {
    const res = await loadResorts(INNSBRUCK, { fetchImpl: routedFetch({}) });
    expect(res.resorts.some((r) => /Nordkette|Patscherkofel/.test(r.name))).toBe(true);
  });

  it('a failing dataset import is treated as empty and falls through to Overpass', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const fetchImpl = routedFetch({ overpass: () => jsonResponse(overpassFixture) });
    const res = await loadResorts(INNSBRUCK, {
      fetchImpl,
      loadSkiAreas: async () => {
        throw new Error('chunk failed');
      },
    });
    expect(res.source).toBe('overpass');
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it('a failed dataset import is not cached: the next search retries and answers from the dataset', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    let attempts = 0;
    const loadSkiAreas = createSkiAreasLoader(async () => {
      attempts += 1;
      if (attempts === 1) throw new Error('chunk failed');
      return { default: nearbyAreas };
    });
    const first = await loadResorts(INNSBRUCK, {
      fetchImpl: routedFetch({ overpass: () => jsonResponse(overpassFixture) }),
      loadSkiAreas,
    });
    expect(first.source).toBe('overpass');

    const fetchImpl = routedFetch({});
    const second = await loadResorts(INNSBRUCK, { fetchImpl, loadSkiAreas });
    expect(second.source).toBe('openskimap');
    expect(fetchImpl.calls).toHaveLength(0);

    await loadResorts(INNSBRUCK, { fetchImpl, loadSkiAreas });
    expect(attempts).toBe(2); // a successful import stays cached
    warn.mockRestore();
  });
});

describe('loadResorts — Overpass mirrors', () => {
  it('first mirror 504, second answers → source overpass, mirrors tried in order', async () => {
    const fetchImpl = routedFetch({
      overpass: (url) => (url.includes('overpass-api.de') ? jsonResponse('Gateway Timeout', 504) : jsonResponse(overpassFixture)),
    });
    const res = await loadResorts(INNSBRUCK, { fetchImpl, loadSkiAreas: noDataset });
    expect(res.source).toBe('overpass');
    expect(res.notice).toBeNull();
    expect(res.resorts).toHaveLength(4);
    expect(res.resorts[0].distanceKm).toBeLessThanOrEqual(res.resorts[1].distanceKm);
    expect(fetchImpl.calls.map((c) => c.url)).toEqual(OVERPASS_URLS.slice(0, 2));
    expect(fetchImpl.calls[1].url).toContain('overpass.kumi.systems');
    for (const { init } of fetchImpl.calls) {
      expect(init.method).toBe('POST');
      expect(init.headers['Content-Type']).toBe('application/x-www-form-urlencoded');
      expect(decodeURIComponent(init.body.replace(/^data=/, ''))).toContain('out center;');
    }
  });

  it('all three mirrors fail → three calls in order, 5 sample resorts and a warning', async () => {
    const answers = [jsonResponse('Gateway Timeout', 504), jsonResponse({ remark: 'error' }), jsonResponse('busy', 429)];
    let i = 0;
    const fetchImpl = routedFetch({ overpass: () => answers[i++] });
    const res = await loadResorts(INNSBRUCK, { fetchImpl, loadSkiAreas: noDataset });
    expect(fetchImpl.calls.map((c) => c.url)).toEqual([...OVERPASS_URLS]);
    expect(res.source).toBe('sample');
    expect(res.resorts).toHaveLength(5);
    expect(res.resorts.every((r) => r.source === 'mock' && Number.isFinite(r.distanceKm))).toBe(true);
    expect(res.notice.kind).toBe('warning');
    expect(res.notice.message).toContain('sample resorts');
    expect(res.notice.message).toContain('HTTP 429');
  });

  it('an empty Overpass answer → sample with the "No named ski resorts" notice', async () => {
    const fetchImpl = routedFetch({ overpass: () => jsonResponse({ elements: [] }) });
    const res = await loadResorts(INNSBRUCK, { fetchImpl, loadSkiAreas: noDataset });
    expect(fetchImpl.calls).toHaveLength(1);
    expect(res.source).toBe('sample');
    expect(res.resorts).toHaveLength(5);
    expect(res.notice).toEqual({
      kind: 'warning',
      message: 'No named ski resorts found within 50 km. Showing 5 sample resorts instead.',
    });
  });

  it('gives each mirror OVERPASS_TIMEOUT_MS (10 s) before moving on', async () => {
    expect(OVERPASS_TIMEOUT_MS).toBe(10000);
    vi.useFakeTimers();
    const fetchImpl = routedFetch({
      overpass: (url, init) => (url.includes('overpass-api.de') ? hang(init) : jsonResponse(overpassFixture)),
    });
    const p = loadResorts(INNSBRUCK, { fetchImpl, loadSkiAreas: noDataset });
    await vi.advanceTimersByTimeAsync(OVERPASS_TIMEOUT_MS - 1);
    expect(fetchImpl.calls).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1);
    const res = await p;
    expect(fetchImpl.calls).toHaveLength(2);
    expect(res.source).toBe('overpass');
  });
});

describe('loadResorts — cancellation', () => {
  it('an abort during a hanging mirror rejects aborted and tries no further mirror', async () => {
    const controller = new AbortController();
    const fetchImpl = routedFetch({ overpass: (_url, init) => hang(init) });
    const p = loadResorts(INNSBRUCK, { fetchImpl, signal: controller.signal, loadSkiAreas: noDataset });
    await vi.waitFor(() => expect(fetchImpl.calls).toHaveLength(1));
    controller.abort();
    await expect(p).rejects.toMatchObject({ kind: 'aborted' });
    expect(fetchImpl.calls).toHaveLength(1);
  });

  it('an abort before the dataset resolves rejects aborted without any fetch', async () => {
    const controller = new AbortController();
    let resolveDataset;
    const dataset = new Promise((resolve) => {
      resolveDataset = resolve;
    });
    const fetchImpl = routedFetch({});
    const p = loadResorts(INNSBRUCK, { fetchImpl, signal: controller.signal, loadSkiAreas: () => dataset });
    controller.abort();
    resolveDataset(nearbyAreas);
    await expect(p).rejects.toMatchObject({ kind: 'aborted' });
    expect(fetchImpl.calls).toHaveLength(0);
  });
});
