import { describe, it, expect, vi, afterEach } from 'vitest';
import { createSkiAreasLoader, loadResorts } from '../src/services/resorts.js';
import { fetchOverpassResorts } from '../src/api/overpass.js';
import { OVERPASS_TIMEOUT_MS, OVERPASS_URLS } from '../src/config.js';
import { routedFetch, jsonResponse, overpassFixture, hang } from './helpers/fakeFetch.js';

const INNSBRUCK = { lat: 47.2692, lon: 11.4041 };
const MUNICH = { lat: 48.137, lon: 11.575 };
// Open-Meteo geocoding coordinates.
const HAMBURG = { lat: 53.55073, lon: 9.99302 };
const BERLIN = { lat: 52.52437, lon: 13.41053 };
const noDataset = async () => [];

/** The `around:` radius (m) of a recorded Overpass call. */
const radiusOf = (call) => Number(/around:(\d+)/.exec(decodeURIComponent(call.init.body.replace(/^data=/, '')))[1]);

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
    expect(res.resorts.length).toBeLessThanOrEqual(30);
    expect(fetchImpl.calls).toHaveLength(0);
  });

  it("Innsbruck's dataset list contains Nordkette or Patscherkofel", async () => {
    const res = await loadResorts(INNSBRUCK, { fetchImpl: routedFetch({}) });
    expect(res.resorts.some((r) => /Nordkette|Patscherkofel/.test(r.name))).toBe(true);
  });

  it('widens the dataset search: nothing within 50 km → nearest ring, info notice with the real distance', async () => {
    const fetchImpl = routedFetch({});
    // ~159 km south of this origin lies "Far Away"; the Innsbruck areas are ~355 km away.
    const origin = { lat: 50.5, lon: 11.4 };
    const res = await loadResorts(origin, { fetchImpl, loadSkiAreas: async () => nearbyAreas });
    expect(res.source).toBe('openskimap');
    expect(res.resorts.map((r) => r.id)).toEqual(['a-far']);
    expect(res.resorts[0].distanceKm).toBeGreaterThan(100);
    expect(res.resorts[0].distanceKm).toBeLessThan(200);
    expect(res.notice).toEqual({
      kind: 'info',
      message: `No resorts within 50 km. Searching within 200 km instead (closest: ${Math.round(res.resorts[0].distanceKm)} km).`,
    });
    expect(fetchImpl.calls).toHaveLength(0);
  });

  it.each([
    [
      'Hamburg',
      HAMBURG,
      (res) => {
        expect(res.notice).toBeNull();
        expect(res.resorts[0].name).toMatch(/Bispingen/);
      },
    ],
    [
      'Berlin',
      BERLIN,
      (res) => {
        expect(res.resorts).toHaveLength(13);
        expect(res.notice.kind).toBe('info');
        expect(res.notice.message).toContain('closest: 130 km');
      },
    ],
  ])('the bundled dataset answers for %s with real resorts and no fetch', async (_name, origin, check) => {
    const fetchImpl = routedFetch({});
    const res = await loadResorts(origin, { fetchImpl });
    expect(res.source).toBe('openskimap');
    expect(res.resorts.length).toBeGreaterThanOrEqual(1);
    expect(res.resorts.every((r) => r.source === 'openskimap')).toBe(true);
    check(res);
    expect(fetchImpl.calls).toHaveLength(0);
  });

  it('a loaded dataset with nothing within 400 km returns no resorts, a warning, and never calls Overpass', async () => {
    const fetchImpl = routedFetch({});
    const res = await loadResorts(INNSBRUCK, {
      fetchImpl,
      loadSkiAreas: async () => [{ id: 'x', name: 'Far', lat: -33, lon: 151 }],
    });
    expect(res).toEqual({
      resorts: [],
      source: 'openskimap',
      notice: { kind: 'warning', message: 'No ski resorts found within 400 km.' },
      coverage: {
        source: 'openskimap',
        requestedKm: null,
        radiusKm: 400,
        steps: [50, 100, 200, 400].map((radiusKm) => expect.objectContaining({ radiusKm, found: 0, shown: 0 })),
      },
    });
    expect(fetchImpl.calls).toHaveLength(0);
  });

  it('an empty dataset array falls through to Overpass', async () => {
    const fetchImpl = routedFetch({ overpass: () => jsonResponse(overpassFixture) });
    const res = await loadResorts(INNSBRUCK, { fetchImpl, loadSkiAreas: async () => [] });
    expect(res.source).toBe('overpass');
    expect(fetchImpl.calls).toHaveLength(1);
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
      overpass: (url) =>
        url.includes('overpass-api.de') ? jsonResponse('Gateway Timeout', 504) : jsonResponse(overpassFixture),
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

  it('all three mirrors fail → no resorts, source null, an error notice naming HTTP 429, no further radius', async () => {
    const answers = [
      jsonResponse('Gateway Timeout', 504),
      jsonResponse({ remark: 'error' }),
      jsonResponse('busy', 429),
    ];
    let i = 0;
    const fetchImpl = routedFetch({ overpass: () => answers[i++] });
    const res = await loadResorts(INNSBRUCK, { fetchImpl, loadSkiAreas: noDataset });
    expect(fetchImpl.calls.map((c) => c.url)).toEqual([...OVERPASS_URLS]);
    expect(radiusOf(fetchImpl.calls[2])).toBe(50000);
    expect(res.resorts).toEqual([]);
    expect(res.source).toBeNull();
    expect(res.notice).toEqual({
      kind: 'error',
      message:
        'Could not load ski resorts: the bundled resort data is unavailable and the live OpenStreetMap lookup failed (HTTP 429).',
    });
  });

  it('an empty Overpass answer widens through every radius and ends with the 400 km warning', async () => {
    const fetchImpl = routedFetch({ overpass: () => jsonResponse({ elements: [] }) });
    const res = await loadResorts(INNSBRUCK, { fetchImpl, loadSkiAreas: noDataset });
    expect(fetchImpl.calls.map(radiusOf)).toEqual([50000, 100000, 200000, 400000]);
    expect(fetchImpl.calls.every((c) => c.url === OVERPASS_URLS[0])).toBe(true);
    expect(res).toEqual({
      resorts: [],
      source: 'overpass',
      notice: { kind: 'warning', message: 'No ski resorts found within 400 km.' },
      coverage: {
        source: 'overpass',
        requestedKm: null,
        radiusKm: 400,
        steps: [50, 100, 200, 400].map((radiusKm) => ({ radiusKm, found: 0, shown: 0, listKey: null })),
      },
    });
  });

  it('Overpass empty at 50 km, hits at 100 km → info notice with the real distance', async () => {
    const fetchImpl = routedFetch({
      overpass: (_url, init) => jsonResponse(radiusOf({ init }) === 50000 ? { elements: [] } : overpassFixture),
    });
    const res = await loadResorts(INNSBRUCK, { fetchImpl, loadSkiAreas: noDataset });
    expect(fetchImpl.calls.map(radiusOf)).toEqual([50000, 100000]);
    expect(res.source).toBe('overpass');
    expect(res.resorts).toHaveLength(4);
    expect(res.notice).toEqual({
      kind: 'info',
      message: `No resorts within 50 km. Searching within 100 km instead (closest: ${Math.round(res.resorts[0].distanceKm)} km).`,
    });
  });

  it.each([
    [
      'a remark timeout',
      () =>
        jsonResponse({ remark: 'runtime error: Query timed out in "query" at line 3 after 26 seconds.', elements: [] }),
    ],
    [
      'an HTML 200 page',
      () => new Response('<html><body>Too busy</body></html>', { headers: { 'Content-Type': 'text/html' } }),
    ],
    ['an XML body', () => new Response('{"elements":[]}', { headers: { 'Content-Type': 'application/xml' } })],
  ])('%s on mirror 1 falls through to mirror 2', async (_name, firstAnswer) => {
    const fetchImpl = routedFetch({
      overpass: (url) => (url === OVERPASS_URLS[0] ? firstAnswer() : jsonResponse(overpassFixture)),
    });
    const res = await loadResorts(INNSBRUCK, { fetchImpl, loadSkiAreas: noDataset });
    expect(fetchImpl.calls.map((c) => c.url)).toEqual(OVERPASS_URLS.slice(0, 2));
    expect(res.source).toBe('overpass');
    expect(res.notice).toBeNull();
  });

  it('fetchOverpassResorts sends the given radius', async () => {
    const fetchImpl = routedFetch({ overpass: () => jsonResponse(overpassFixture) });
    await fetchOverpassResorts(INNSBRUCK.lat, INNSBRUCK.lon, { fetchImpl, radiusM: 200000 });
    expect(decodeURIComponent(fetchImpl.calls[0].init.body.replace(/^data=/, ''))).toContain('around:200000');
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

  it('an abort between two Overpass radii rejects aborted', async () => {
    const controller = new AbortController();
    const fetchImpl = routedFetch({
      overpass: () => {
        controller.abort();
        return jsonResponse({ elements: [] });
      },
    });
    const p = loadResorts(INNSBRUCK, { fetchImpl, signal: controller.signal, loadSkiAreas: noDataset });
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
