import { describe, it, expect } from 'vitest';
import * as routeModule from '../src/lib/route.js';
import { STEPS, PAGES, parseRoute, formatRoute, withStep, toPage, backFrom } from '../src/lib/route.js';

const EMPTY_SEARCH = { location: null, date: null, level: null, radius: null };
const MUNICH = { label: 'Munich', lat: 48.1374, lon: 11.5755 };
const QUERY = 'loc=Munich&lat=48.1374&lon=11.5755&date=2026-12-17&level=expert';

describe('module surface', () => {
  it('exports exactly STEPS, PAGES, parseRoute, formatRoute, withStep, toPage, backFrom', () => {
    expect(Object.keys(routeModule).sort()).toEqual([
      'PAGES',
      'STEPS',
      'backFrom',
      'formatRoute',
      'parseRoute',
      'toPage',
      'withStep',
    ]);
  });

  it('STEPS is the frozen list of the three steps', () => {
    expect(STEPS).toEqual(['search', 'resorts', 'resort']);
    expect(Object.isFrozen(STEPS)).toBe(true);
  });

  it('PAGES is the frozen list of the three pages', () => {
    expect(PAGES).toEqual(['legal', 'privacy', 'changelog']);
    expect(Object.isFrozen(PAGES)).toBe(true);
  });
});

describe('page routes', () => {
  const SEARCH = { location: MUNICH, date: '2026-12-17', level: 'expert', radius: null };
  const FROM_SEARCH = { step: 'search', resortId: null };

  it.each(PAGES)('parses #/%s as the page coming from search', (page) => {
    expect(parseRoute(`#/${page}`)).toEqual({ step: page, resortId: null, search: EMPTY_SEARCH, from: FROM_SEARCH });
  });

  it('reads the search and a resort origin from the page query', () => {
    expect(parseRoute(`#/privacy?${QUERY}&from=resort&rid=a%2Fb`)).toEqual({
      step: 'privacy',
      resortId: null,
      search: SEARCH,
      from: { step: 'resort', resortId: 'a/b' },
    });
  });

  it('reads a resorts origin without an id', () => {
    expect(parseRoute(`#/legal?${QUERY}&from=resorts&rid=x`).from).toEqual({ step: 'resorts', resortId: null });
  });

  it.each([
    ['an unknown origin', 'from=foo'],
    ['a page origin', 'from=legal'],
    ['a resort origin without an id', 'from=resort'],
    ['a resort origin with an empty id', 'from=resort&rid='],
  ])('falls back to a search origin for %s', (_name, query) => {
    expect(parseRoute(`#/legal?${QUERY}&${query}`).from).toEqual(FROM_SEARCH);
  });

  it('formats the page path, the shared params, then from and rid', () => {
    const route = { step: 'privacy', resortId: null, search: SEARCH, from: { step: 'resort', resortId: 'a/b' } };
    expect(formatRoute(route)).toBe(`#/privacy?${QUERY}&from=resort&rid=a%2Fb`);
  });

  it('omits from=search and writes rid only for a resort origin', () => {
    expect(formatRoute({ step: 'legal', resortId: null, search: EMPTY_SEARCH, from: FROM_SEARCH })).toBe('#/legal');
    expect(
      formatRoute({
        step: 'changelog',
        resortId: null,
        search: EMPTY_SEARCH,
        from: { step: 'resorts', resortId: 'x' },
      }),
    ).toBe('#/changelog?from=resorts');
  });

  it.each([
    { step: 'legal', resortId: null, search: SEARCH, from: FROM_SEARCH },
    { step: 'privacy', resortId: null, search: SEARCH, from: { step: 'resorts', resortId: null } },
    { step: 'changelog', resortId: null, search: EMPTY_SEARCH, from: { step: 'resort', resortId: 'way/7 ä' } },
  ])('parseRoute(formatRoute(r)) equals r for page $step', (route) => {
    expect(parseRoute(formatRoute(route))).toEqual(route);
  });

  it('flow routes carry no from key', () => {
    for (const hash of ['#/', `#/resorts?${QUERY}`, `#/resort/x?${QUERY}&from=resorts`]) {
      expect(parseRoute(hash)).not.toHaveProperty('from');
    }
    expect(
      formatRoute({ step: 'resorts', resortId: null, search: SEARCH, from: { step: 'resort', resortId: 'x' } }),
    ).toBe(`#/resorts?${QUERY}`);
  });
});

describe('toPage and backFrom', () => {
  const search = { location: { ...MUNICH }, date: '2026-12-17', level: 'expert', radius: null };
  const flowRoutes = [
    { step: 'search', resortId: null, search },
    { step: 'resorts', resortId: null, search },
    { step: 'resort', resortId: 'osm-way-1', search },
  ];

  it.each(flowRoutes)('toPage from $step records the origin and copies the search', (route) => {
    const page = toPage(route, 'legal');
    expect(page).toEqual({
      step: 'legal',
      resortId: null,
      search,
      from: { step: route.step, resortId: route.resortId },
    });
    page.search.location.label = 'Changed';
    expect(route.search.location.label).toBe('Munich');
  });

  it('drops a stray resortId on a non-resort origin', () => {
    expect(toPage({ step: 'resorts', resortId: 'x', search }, 'privacy').from).toEqual({
      step: 'resorts',
      resortId: null,
    });
  });

  it('keeps the original origin when moving page to page, so Back lands on the flow step', () => {
    const legal = toPage(flowRoutes[2], 'legal');
    const privacy = toPage(legal, 'privacy');
    expect(privacy.from).toEqual({ step: 'resort', resortId: 'osm-way-1' });
    expect(backFrom(privacy)).toEqual(flowRoutes[2]);
  });

  it('throws a TypeError for an unknown page', () => {
    expect(() => toPage(flowRoutes[0], 'imprint')).toThrow(new TypeError('unknown page: imprint'));
    expect(() => toPage(flowRoutes[0], 'resorts')).toThrow(TypeError);
  });

  it.each(flowRoutes)('backFrom(toPage(r, p)) gives r for step $step', (route) => {
    for (const page of PAGES) expect(backFrom(toPage(route, page))).toEqual(route);
  });

  it('backFrom a parsed page goes to its origin with the search, through the URL', () => {
    const hash = formatRoute(toPage(flowRoutes[2], 'changelog'));
    expect(formatRoute(backFrom(parseRoute(hash)))).toBe(formatRoute(flowRoutes[2]));
  });

  it('backFrom a flow route returns a copy of it', () => {
    const back = backFrom(flowRoutes[1]);
    expect(back).toEqual(flowRoutes[1]);
    back.search.location.label = 'Changed';
    expect(search.location.label).toBe('Munich');
  });

  it('backFrom a page without from goes to search', () => {
    expect(backFrom({ step: 'legal', resortId: null, search })).toEqual({ step: 'search', resortId: null, search });
  });
});

describe('parseRoute', () => {
  it.each(['', '#', '#/'])('reads %j as the search step with an empty search', (hash) => {
    expect(parseRoute(hash)).toEqual({ step: 'search', resortId: null, search: EMPTY_SEARCH });
  });

  it('reads search params on the search step', () => {
    expect(parseRoute(`#/?${QUERY}`)).toEqual({
      step: 'search',
      resortId: null,
      search: { location: MUNICH, date: '2026-12-17', level: 'expert', radius: null },
    });
  });

  it('reads the resorts overview with the full search', () => {
    expect(parseRoute(`#/resorts?${QUERY}`)).toEqual({
      step: 'resorts',
      resortId: null,
      search: { location: MUNICH, date: '2026-12-17', level: 'expert', radius: null },
    });
  });

  it.each(['osm-way-123', 'a3f9c0d1e2b4a5f6c7d8e9f0a1b2c3d4e5f6a7b8'])('decodes resort id %s', (id) => {
    const route = parseRoute(`#/resort/${id}?${QUERY}`);
    expect(route.step).toBe('resort');
    expect(route.resortId).toBe(id);
    expect(route.search.location).toEqual(MUNICH);
  });

  it('decodes a percent-encoded resort id', () => {
    expect(parseRoute('#/resort/osm%2Fway%20123').resortId).toBe('osm/way 123');
  });

  it.each(['#/foo', '#/resorts/x', '#/resort/', '#/resort/a/b', 'nonsense'])(
    'falls back to search with an empty search for %j',
    (hash) => {
      expect(parseRoute(`${hash}?${QUERY}`)).toEqual({ step: 'search', resortId: null, search: EMPTY_SEARCH });
    },
  );

  it('falls back to search for a malformed escape in the id without throwing', () => {
    expect(() => parseRoute(`#/resort/%E0%A4%A?${QUERY}`)).not.toThrow();
    expect(parseRoute(`#/resort/%E0%A4%A?${QUERY}`)).toEqual({
      step: 'search',
      resortId: null,
      search: EMPTY_SEARCH,
    });
  });

  it.each([
    ['lat out of range', 'loc=X&lat=95&lon=11.5755'],
    ['lon out of range', 'loc=X&lat=48&lon=181'],
    ['lon not a number', 'loc=X&lat=48.1374&lon=abc'],
    ['lon missing', 'loc=X&lat=48.1374'],
    ['lat empty', 'loc=X&lat=&lon=11.5755'],
  ])('gives location null when %s', (_name, query) => {
    expect(parseRoute(`#/resorts?${query}`).search.location).toBeNull();
  });

  it('falls back to a "lat, lon" label with 4 decimals when loc is empty or missing', () => {
    const expected = { label: '48.1374, 11.5755', lat: 48.1374, lon: 11.5755 };
    expect(parseRoute('#/resorts?loc=&lat=48.1374&lon=11.5755').search.location).toEqual(expected);
    expect(parseRoute('#/resorts?lat=48.13741&lon=11.57549').search.location.label).toBe('48.1374, 11.5755');
  });

  it.each(['2026-13', '17.12.2026', '2026-12-1'])('drops the bad date %j', (date) => {
    expect(parseRoute(`#/resorts?date=${date}`).search.date).toBeNull();
  });

  it('passes level through raw and gives null when absent', () => {
    expect(parseRoute('#/resorts?level=whatever').search.level).toBe('whatever');
    expect(parseRoute('#/resorts').search.level).toBeNull();
  });
});

describe('formatRoute', () => {
  it('formats each step without params when the search is empty', () => {
    expect(formatRoute({ step: 'search', resortId: null, search: EMPTY_SEARCH })).toBe('#/');
    expect(formatRoute({ step: 'resorts', resortId: null, search: EMPTY_SEARCH })).toBe('#/resorts');
    expect(formatRoute({ step: 'resort', resortId: 'osm/way 1', search: EMPTY_SEARCH })).toBe('#/resort/osm%2Fway%201');
  });

  it('uses the fixed parameter order and toFixed(4)', () => {
    const route = {
      step: 'resorts',
      resortId: null,
      search: { level: 'expert', date: '2026-12-17', location: { label: 'Munich', lat: 48.13741, lon: 11.5 } },
    };
    expect(formatRoute(route)).toBe('#/resorts?loc=Munich&lat=48.1374&lon=11.5000&date=2026-12-17&level=expert');
  });

  it('emits only the set fields', () => {
    expect(
      formatRoute({ step: 'resorts', resortId: null, search: { location: null, date: '2026-12-17', level: null } }),
    ).toBe('#/resorts?date=2026-12-17');
  });

  it('encodes labels with spaces, commas, umlauts and & so they round-trip', () => {
    const label = 'Garmisch-Partenkirchen, Bayern & Österreich';
    const route = {
      step: 'resorts',
      resortId: null,
      search: { location: { label, lat: 47.5, lon: 11.1 }, date: null, level: null },
    };
    const hash = formatRoute(route);
    expect(hash).not.toMatch(/[ ,Ö]/);
    expect(hash.split('?')[1].split('&')).toHaveLength(3);
    expect(parseRoute(hash).search.location.label).toBe(label);
  });
});

describe('round trip', () => {
  const search = {
    location: { label: 'München, Zentrum & Co', lat: 48.1374, lon: 11.5755 },
    date: '2026-12-17',
    level: 'expert',
    radius: null,
  };
  it.each([
    { step: 'search', resortId: null, search },
    { step: 'resorts', resortId: null, search },
    { step: 'resort', resortId: 'osm-way-123', search },
    { step: 'resort', resortId: 'way/7 ä', search: EMPTY_SEARCH },
  ])('parseRoute(formatRoute(r)) equals r for step $step', (route) => {
    expect(parseRoute(formatRoute(route))).toEqual(route);
  });
});

describe('withStep', () => {
  const base = {
    step: 'resorts',
    resortId: null,
    search: { location: { ...MUNICH }, date: '2026-12-17', level: 'expert', radius: null },
  };

  it('keeps the search and changes only step and id', () => {
    expect(withStep(base, 'resort', 'osm-way-123')).toEqual({ ...base, step: 'resort', resortId: 'osm-way-123' });
    expect(withStep(base, 'search')).toEqual({ ...base, step: 'search', resortId: null });
  });

  it('copies the search so mutating the copy leaves the original alone', () => {
    const copy = withStep(base, 'resort', 'x');
    copy.search.location.label = 'Changed';
    copy.search.date = null;
    expect(base.search.location.label).toBe('Munich');
    expect(base.search.date).toBe('2026-12-17');
  });
});
