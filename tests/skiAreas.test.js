import { describe, it, expect } from 'vitest';
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { centroidOf, toSkiArea, transformSkiAreas, round5, skiAreasWithin, nearestSkiAreas } from '../src/lib/skiAreas.js';
import { SEARCH_RADII_M, SEARCH_RADIUS_M } from '../src/config.js';
import { haversineKm } from '../src/lib/geo.js';
import dataset from '../src/data/skiAreas.json';

const dir = dirname(fileURLToPath(import.meta.url));
const FIXTURE_PATH = join(dir, 'fixtures', 'ski-areas-sample.geojson');
const fixture = JSON.parse(readFileSync(FIXTURE_PATH, 'utf8'));
const INNSBRUCK = { lat: 47.2692, lon: 11.4041 };
const MUNICH = { lat: 48.137, lon: 11.575 };

const hasAtMost5Decimals = (x) => Math.abs(x * 1e5 - Math.round(x * 1e5)) < 1e-6;

describe('centroidOf', () => {
  it('returns Point coordinates as {lat, lon} (GeoJSON order is [lon, lat])', () => {
    expect(centroidOf({ type: 'Point', coordinates: [11.5, 47.25] })).toEqual({ lat: 47.25, lon: 11.5 });
  });

  it('averages LineString vertices', () => {
    expect(centroidOf({ type: 'LineString', coordinates: [[8, 45], [9, 46]] })).toEqual({ lat: 45.5, lon: 8.5 });
  });

  it('averages MultiLineString vertices', () => {
    const c = centroidOf({ type: 'MultiLineString', coordinates: [[[0, 0], [2, 2]], [[4, 4]]] });
    expect(c).toEqual({ lat: 2, lon: 2 });
  });

  it('averages a Polygon outer ring without double-counting the closing vertex', () => {
    const c = centroidOf({
      type: 'Polygon',
      coordinates: [
        [[10, 46], [12, 46], [12, 48], [10, 48], [10, 46]],
        [[50, 50], [51, 50], [51, 51], [50, 50]],
      ],
    });
    expect(c).toEqual({ lat: 47, lon: 11 });
  });

  it('averages the outer rings of a MultiPolygon', () => {
    const c = centroidOf({
      type: 'MultiPolygon',
      coordinates: [[[[0, 0], [2, 0], [2, 2], [0, 0]]], [[[4, 0], [6, 0], [6, 2], [4, 0]]]],
    });
    expect(c.lon).toBeCloseTo(20 / 6, 10);
    expect(c.lat).toBeCloseTo(4 / 6, 10);
  });

  it.each([
    null,
    undefined,
    {},
    { type: 'Point' },
    { type: 'Point', coordinates: [] },
    { type: 'Point', coordinates: ['x', 47] },
    { type: 'Point', coordinates: [NaN, 47] },
    { type: 'Polygon', coordinates: [] },
    { type: 'LineString', coordinates: [[1, Infinity]] },
    { type: 'GeometryCollection', geometries: [] },
  ])('returns null for unusable geometry %#', (geometry) => {
    expect(centroidOf(geometry)).toBeNull();
  });
});

describe('round5', () => {
  it('rounds to 5 decimals', () => {
    expect(round5(47.987654321)).toBe(47.98765);
    expect(round5(11.123456789)).toBe(11.12346);
    expect(round5(-0.000004)).toBeCloseTo(0, 10);
  });
});

describe('toSkiArea', () => {
  const byId = (id) => fixture.features.find((f) => f.properties.id === id);

  it('maps a Point feature with country, lift and run counts, rounded to 5 decimals', () => {
    expect(toSkiArea(byId('b-point'))).toEqual({
      id: 'b-point',
      name: 'Point Peak',
      lat: 47.98765,
      lon: 11.12346,
      country: 'AT',
      lifts: 3,
      runs: 5,
    });
  });

  it('omits optional fields when unknown', () => {
    const a = toSkiArea(byId('a-polygon'));
    expect(a).toEqual({ id: 'a-polygon', name: 'Polygon Pistes', lat: 47, lon: 11 });
    expect(Object.keys(a)).toEqual(['id', 'name', 'lat', 'lon']);
  });

  it('keeps a mixed downhill+nordic area and counts runs of every activity', () => {
    const c = toSkiArea(byId('c-multipolygon'));
    expect(c).toMatchObject({ id: 'c-multipolygon', name: 'Multi Mountain', lat: 0.66667, lon: 3.33333, runs: 5 });
    expect(c).not.toHaveProperty('country');
    expect(c).not.toHaveProperty('lifts');
  });

  it.each(['e-nameless', 'f-abandoned', 'g-disused', 'h-nordic'])('drops %s', (id) => {
    expect(toSkiArea(byId(id))).toBeNull();
  });

  it('drops blank names, missing geometry and non-features', () => {
    const base = byId('a-polygon');
    expect(toSkiArea({ ...base, properties: { ...base.properties, name: '   ' } })).toBeNull();
    expect(toSkiArea({ ...base, geometry: null })).toBeNull();
    expect(toSkiArea({ ...base, properties: { ...base.properties, id: undefined } })).toBeNull();
    expect(toSkiArea(null)).toBeNull();
  });

  it('trims the name', () => {
    const base = byId('a-polygon');
    expect(toSkiArea({ ...base, properties: { ...base.properties, name: '  Trim Me ' } }).name).toBe('Trim Me');
  });
});

describe('transformSkiAreas', () => {
  it('filters, dedupes by id (first wins) and sorts by id', () => {
    const out = transformSkiAreas(fixture);
    expect(out.map((a) => a.id)).toEqual(['a-polygon', 'b-point', 'c-multipolygon', 'd-line']);
    expect(out.find((a) => a.id === 'b-point').name).toBe('Point Peak');
    expect(out.find((a) => a.id === 'd-line')).toEqual({ id: 'd-line', name: 'Line Lift', lat: 45.5, lon: 8.5 });
  });

  it('is stable regardless of feature order', () => {
    const reversed = { ...fixture, features: [...fixture.features].reverse() };
    const a = transformSkiAreas(fixture).filter((x) => x.id !== 'b-point');
    const b = transformSkiAreas(reversed).filter((x) => x.id !== 'b-point');
    expect(JSON.stringify(b)).toBe(JSON.stringify(a));
  });

  it('returns [] for input without features', () => {
    expect(transformSkiAreas(null)).toEqual([]);
    expect(transformSkiAreas({})).toEqual([]);
  });
});

describe('skiAreasWithin', () => {
  // 0.4° lat ≈ 44.5 km (inside 50 km), 0.5° lat ≈ 55.6 km (outside): clear margins.
  const areas = [
    { id: 'far', name: 'Far', lat: INNSBRUCK.lat + 0.5, lon: INNSBRUCK.lon },
    { id: 'edge', name: 'Edge', lat: INNSBRUCK.lat + 0.4, lon: INNSBRUCK.lon },
    { id: 'z', name: 'Zeta', lat: INNSBRUCK.lat + 0.03, lon: INNSBRUCK.lon },
    { id: 'a', name: 'Alpha', lat: INNSBRUCK.lat + 0.03, lon: INNSBRUCK.lon },
    { id: 'near', name: 'Near', lat: INNSBRUCK.lat + 0.01, lon: INNSBRUCK.lon },
  ];

  it('keeps areas inside the radius, sorted by distance then name, tagged openskimap', () => {
    const out = skiAreasWithin(areas, INNSBRUCK);
    expect(out.map((a) => a.id)).toEqual(['near', 'a', 'z', 'edge']);
    for (const a of out) {
      expect(a.source).toBe('openskimap');
      expect(a.distanceKm).toBeCloseTo(haversineKm(INNSBRUCK, a), 10);
    }
    expect(out[3].distanceKm).toBeGreaterThan(40);
    expect(out[3].distanceKm).toBeLessThan(50);
  });

  it('honours a custom radius and does not mutate the input', () => {
    const copy = JSON.parse(JSON.stringify(areas));
    expect(skiAreasWithin(areas, INNSBRUCK, 60000).map((a) => a.id)).toContain('far');
    expect(skiAreasWithin(areas, INNSBRUCK, 2000).map((a) => a.id)).toEqual(['near']);
    expect(areas).toEqual(copy);
  });
});

describe('nearestSkiAreas', () => {
  // 1° lat ≈ 111.2 km along a meridian.
  const at = (id, km) => ({ id, name: id, lat: INNSBRUCK.lat + km / 111.195, lon: INNSBRUCK.lon });

  it('stops at 50 km when something is within 50 km', () => {
    const out = nearestSkiAreas([at('far', 80), at('near', 20)], INNSBRUCK);
    expect(out.radiusM).toBe(50000);
    expect(out.areas.map((a) => a.id)).toEqual(['near']);
  });

  it('widens to the first radius with a hit, nearest first', () => {
    const out = nearestSkiAreas([at('b', 180), at('a', 130), at('c', 300)], INNSBRUCK);
    expect(out.radiusM).toBe(200000);
    expect(out.areas.map((a) => a.id)).toEqual(['a', 'b']);
    expect(out.areas.every((a) => a.source === 'openskimap' && a.distanceKm <= 200)).toBe(true);
  });

  it('returns [] with the last radius when nothing is within 400 km', () => {
    expect(nearestSkiAreas([at('x', 450)], INNSBRUCK)).toEqual({ radiusM: 400000, areas: [] });
    expect(nearestSkiAreas([], INNSBRUCK)).toEqual({ radiusM: 400000, areas: [] });
  });

  it('includes an area exactly on the radius boundary', () => {
    const edge = { id: 'edge', name: 'Edge', lat: 47.9, lon: INNSBRUCK.lon };
    const km = haversineKm(INNSBRUCK, edge);
    const out = nearestSkiAreas([edge], INNSBRUCK, [km * 1000, 400000]);
    expect(out.radiusM).toBe(km * 1000);
    expect(out.areas.map((a) => a.id)).toEqual(['edge']);
  });

  it('SEARCH_RADII_M starts at SEARCH_RADIUS_M and ascends', () => {
    expect(SEARCH_RADII_M).toEqual([50000, 100000, 200000, 400000]);
    expect(SEARCH_RADII_M[0]).toBe(SEARCH_RADIUS_M);
    for (let i = 1; i < SEARCH_RADII_M.length; i++) expect(SEARCH_RADII_M[i]).toBeGreaterThan(SEARCH_RADII_M[i - 1]);
    expect(Object.isFrozen(SEARCH_RADII_M)).toBe(true);
  });
});

describe('bundled dataset src/data/skiAreas.json', () => {
  it('is a large array of well-formed entries', () => {
    expect(Array.isArray(dataset)).toBe(true);
    expect(dataset.length).toBeGreaterThan(1000);
    for (const a of dataset) {
      expect(typeof a.id).toBe('string');
      expect(typeof a.name).toBe('string');
      expect(Number.isFinite(a.lat) && Number.isFinite(a.lon)).toBe(true);
      expect(hasAtMost5Decimals(a.lat) && hasAtMost5Decimals(a.lon)).toBe(true);
    }
  });

  it('has ski areas near Innsbruck, including Nordkette or Patscherkofel', () => {
    const near = skiAreasWithin(dataset, INNSBRUCK);
    expect(near.length).toBeGreaterThan(0);
    expect(near.some((a) => /Nordkette|Patscherkofel/.test(a.name))).toBe(true);
  });

  it('has ski areas near Munich', () => {
    expect(skiAreasWithin(dataset, MUNICH).length).toBeGreaterThan(0);
  });
});

describe('scripts/update-resorts.mjs', () => {
  it('writes the transformed fixture with --input/--output', () => {
    const tmp = mkdtempSync(join(tmpdir(), 'ski-areas-'));
    try {
      const out = join(tmp, 'out.json');
      execFileSync(process.execPath, [join(dir, '..', 'scripts', 'update-resorts.mjs'), '--input', FIXTURE_PATH, '--output', out], {
        stdio: 'pipe',
      });
      const text = readFileSync(out, 'utf8');
      expect(text.endsWith('\n')).toBe(true);
      expect(JSON.parse(text)).toEqual(transformSkiAreas(fixture));
      expect(text).toBe(`${JSON.stringify(transformSkiAreas(fixture))}\n`);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });
});
