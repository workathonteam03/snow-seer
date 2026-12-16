import { describe, it, expect } from 'vitest';
import * as routeModule from '../src/lib/route.js';
import { STEPS, parseRoute, formatRoute, withStep } from '../src/lib/route.js';

const EMPTY_SEARCH = { location: null, date: null, level: null };
const MUNICH = { label: 'Munich', lat: 48.1374, lon: 11.5755 };
const QUERY = 'loc=Munich&lat=48.1374&lon=11.5755&date=2026-12-17&level=expert';

describe('module surface', () => {
  it('exports exactly STEPS, parseRoute, formatRoute, withStep', () => {
    expect(Object.keys(routeModule).sort()).toEqual(['STEPS', 'formatRoute', 'parseRoute', 'withStep']);
  });

  it('STEPS is the frozen list of the three steps', () => {
    expect(STEPS).toEqual(['search', 'resorts', 'resort']);
    expect(Object.isFrozen(STEPS)).toBe(true);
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
      search: { location: MUNICH, date: '2026-12-17', level: 'expert' },
    });
  });

  it('reads the resorts overview with the full search', () => {
    expect(parseRoute(`#/resorts?${QUERY}`)).toEqual({
      step: 'resorts',
      resortId: null,
      search: { location: MUNICH, date: '2026-12-17', level: 'expert' },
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
    expect(formatRoute({ step: 'resort', resortId: 'osm/way 1', search: EMPTY_SEARCH })).toBe(
      '#/resort/osm%2Fway%201',
    );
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
    expect(formatRoute({ step: 'resorts', resortId: null, search: { location: null, date: '2026-12-17', level: null } })).toBe(
      '#/resorts?date=2026-12-17',
    );
  });

  it('encodes labels with spaces, commas, umlauts and & so they round-trip', () => {
    const label = 'Garmisch-Partenkirchen, Bayern & Österreich';
    const route = { step: 'resorts', resortId: null, search: { location: { label, lat: 47.5, lon: 11.1 }, date: null, level: null } };
    const hash = formatRoute(route);
    expect(hash).not.toMatch(/[ ,Ö]/);
    expect(hash.split('?')[1].split('&')).toHaveLength(3);
    expect(parseRoute(hash).search.location.label).toBe(label);
  });
});

describe('round trip', () => {
  const search = { location: { label: 'München, Zentrum & Co', lat: 48.1374, lon: 11.5755 }, date: '2026-12-17', level: 'expert' };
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
  const base = { step: 'resorts', resortId: null, search: { location: { ...MUNICH }, date: '2026-12-17', level: 'expert' } };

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
