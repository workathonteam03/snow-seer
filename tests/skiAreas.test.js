import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, mkdtempSync, rmSync, statSync, writeFileSync, existsSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import {
  centroidOf,
  toSkiArea,
  midElevationM,
  transformSkiAreas,
  round5,
  skiAreasWithin,
  nearestSkiAreas,
  toSkiAreaProfile,
  transformSkiAreaProfiles,
  mergeWebsites,
} from '../src/lib/skiAreas.js';
import { SEARCH_RADII_M, SEARCH_RADIUS_M } from '../src/config.js';
import { haversineKm } from '../src/lib/geo.js';
import { websiteUrl } from '../src/lib/resortLinks.js';
import { isLatinText } from '../src/lib/englishName.js';
import dataset from '../src/data/skiAreas.json';

const dir = dirname(fileURLToPath(import.meta.url));
const FIXTURE_PATH = join(dir, 'fixtures', 'ski-areas-sample.geojson');
const PROFILES_PATH = join(dir, '..', 'src', 'data', 'skiAreaProfiles.json');
const SCRIPT_PATH = join(dir, '..', 'scripts', 'update-resorts.mjs');
const fixture = JSON.parse(readFileSync(FIXTURE_PATH, 'utf8'));
const INNSBRUCK = { lat: 47.2692, lon: 11.4041 };
const MUNICH = { lat: 48.137, lon: 11.575 };

const hasAtMost5Decimals = (x) => Math.abs(x * 1e5 - Math.round(x * 1e5)) < 1e-6;

describe('centroidOf', () => {
  it('returns Point coordinates as {lat, lon} (GeoJSON order is [lon, lat])', () => {
    expect(centroidOf({ type: 'Point', coordinates: [11.5, 47.25] })).toEqual({ lat: 47.25, lon: 11.5 });
  });

  it('averages LineString vertices', () => {
    expect(
      centroidOf({
        type: 'LineString',
        coordinates: [
          [8, 45],
          [9, 46],
        ],
      }),
    ).toEqual({ lat: 45.5, lon: 8.5 });
  });

  it('averages MultiLineString vertices', () => {
    const c = centroidOf({
      type: 'MultiLineString',
      coordinates: [
        [
          [0, 0],
          [2, 2],
        ],
        [[4, 4]],
      ],
    });
    expect(c).toEqual({ lat: 2, lon: 2 });
  });

  it('averages a Polygon outer ring without double-counting the closing vertex', () => {
    const c = centroidOf({
      type: 'Polygon',
      coordinates: [
        [
          [10, 46],
          [12, 46],
          [12, 48],
          [10, 48],
          [10, 46],
        ],
        [
          [50, 50],
          [51, 50],
          [51, 51],
          [50, 50],
        ],
      ],
    });
    expect(c).toEqual({ lat: 47, lon: 11 });
  });

  it('averages the outer rings of a MultiPolygon', () => {
    const c = centroidOf({
      type: 'MultiPolygon',
      coordinates: [
        [
          [
            [0, 0],
            [2, 0],
            [2, 2],
            [0, 0],
          ],
        ],
        [
          [
            [4, 0],
            [6, 0],
            [6, 2],
            [4, 0],
          ],
        ],
      ],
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

describe('midElevationM', () => {
  it('is the rounded midpoint', () => {
    expect(midElevationM(867, 2269)).toBe(1568);
    expect(midElevationM(905, 2334)).toBe(1620);
    expect(midElevationM(1000, 1000)).toBe(1000);
  });

  it('is undefined for a missing end or min > max', () => {
    expect(midElevationM(undefined, 2000)).toBeUndefined();
    expect(midElevationM(1000, undefined)).toBeUndefined();
    expect(midElevationM(1000, NaN)).toBeUndefined();
    expect(midElevationM(2000, 1000)).toBeUndefined();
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
      elevationM: 1620,
      website: 'https://www.b-point.example/',
    });
  });

  it('adds elevationM, the rounded midpoint, from the statistics elevations', () => {
    const base = byId('a-polygon');
    const withStats = (statistics) => toSkiArea({ ...base, properties: { ...base.properties, statistics } });
    expect(withStats({ minElevation: 867, maxElevation: 2269 }).elevationM).toBe(1568);
    expect(withStats({ minElevation: 867 })).not.toHaveProperty('elevationM');
    expect(withStats({ maxElevation: 2269 })).not.toHaveProperty('elevationM');
    expect(withStats({ minElevation: 2000, maxElevation: 1000 })).not.toHaveProperty('elevationM');
    expect(withStats(undefined)).not.toHaveProperty('elevationM');
  });

  it('omits optional fields when unknown', () => {
    const a = toSkiArea(byId('a-polygon'));
    expect(a).toEqual({ id: 'a-polygon', name: 'Polygon Pistes', lat: 47, lon: 11 });
    expect(Object.keys(a)).toEqual(['id', 'name', 'lat', 'lon']);
  });

  it('keeps a mixed downhill+nordic area and counts downhill runs only', () => {
    const c = toSkiArea(byId('c-multipolygon'));
    expect(c).toMatchObject({ id: 'c-multipolygon', name: 'Multi Mountain', lat: 0.66667, lon: 3.33333, runs: 3 });
    expect(c).not.toHaveProperty('country');
    expect(c).not.toHaveProperty('lifts');
  });

  it('byActivity without downhill gives runs 0', () => {
    const base = byId('a-polygon');
    const statistics = { runs: { byActivity: { nordic: { byDifficulty: { easy: { count: 2 } } } } } };
    expect(toSkiArea({ ...base, properties: { ...base.properties, statistics } }).runs).toBe(0);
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

  it.each([undefined, [], ['skimu.cz', 'javascript:alert(1)'], 'https://a.cz/'])(
    'has no website key for websites %j',
    (websites) => {
      const base = byId('a-polygon');
      const area = toSkiArea({ ...base, properties: { ...base.properties, websites } });
      expect(area).not.toHaveProperty('website');
    },
  );

  it('trims the name', () => {
    const base = byId('a-polygon');
    expect(toSkiArea({ ...base, properties: { ...base.properties, name: '  Trim Me ' } }).name).toBe('Trim Me');
  });

  it('toSkiArea uses nameOf and adds originalName only when set', () => {
    const calls = [];
    const nameOf = (name, country, props) => {
      calls.push([name, country, props.id]);
      return name === 'Point Peak' ? { display: 'Peak Display', original: 'Пик' } : { display: name, original: null };
    };
    const b = toSkiArea(byId('b-point'), { nameOf });
    expect(b).toEqual({
      id: 'b-point',
      name: 'Peak Display',
      lat: 47.98765,
      lon: 11.12346,
      country: 'AT',
      lifts: 3,
      runs: 5,
      elevationM: 1620,
      website: 'https://www.b-point.example/',
      originalName: 'Пик',
    });
    expect(Object.keys(b).at(-2)).toBe('website');
    expect(Object.keys(b).at(-1)).toBe('originalName');
    expect(toSkiArea(byId('a-polygon'), { nameOf })).not.toHaveProperty('originalName');
    expect(calls).toEqual([
      ['Point Peak', 'AT', 'b-point'],
      ['Polygon Pistes', undefined, 'a-polygon'],
    ]);
    const empty = toSkiArea(byId('b-point'), { nameOf: (n) => ({ display: n, original: '' }) });
    expect(empty).not.toHaveProperty('originalName');
  });

  it('default nameOf leaves name unchanged and adds no originalName', () => {
    const base = byId('a-polygon');
    const a = toSkiArea({ ...base, properties: { ...base.properties, name: 'Уязы-Тау (Uyazy-Tau)' } });
    expect(a.name).toBe('Уязы-Тау (Uyazy-Tau)');
    expect(a).not.toHaveProperty('originalName');
  });

  it('nameOf does not change the rejection rules (checked on the source name)', () => {
    const base = byId('a-polygon');
    const nameOf = () => ({ display: 'Something', original: 'X' });
    expect(toSkiArea({ ...base, properties: { ...base.properties, name: '  ' } }, { nameOf })).toBeNull();
    expect(toSkiArea(byId('f-abandoned'), { nameOf })).toBeNull();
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

  it('nameOf does not change id or the dedup and sort order', () => {
    // Reverse-alphabetical display names: ids and order must still follow the source ids.
    const nameOf = (name) => ({ display: `Z${1000 - name.length} ${name}`, original: name });
    const first = fixture.features.find((f) => f.properties.id === 'b-point');
    const dup = { ...first, properties: { ...first.properties, name: 'Duplicate' } };
    const plain = transformSkiAreas({ features: [...fixture.features, dup] });
    const named = transformSkiAreas({ features: [...fixture.features, dup] }, { nameOf });
    expect(named.map((a) => a.id)).toEqual(plain.map((a) => a.id));
    expect(named.find((a) => a.id === 'b-point').originalName).toBe('Point Peak');
  });
});

describe('toSkiAreaProfile', () => {
  const byId = (id) => fixture.features.find((f) => f.properties.id === id);
  const withStats = (statistics) => {
    const base = byId('b-point');
    return { ...base, properties: { ...base.properties, statistics } };
  };

  it('reads downhill runsKm (1 decimal), runs, lifts and top-level elevation (whole metres)', () => {
    expect(toSkiAreaProfile(byId('b-point'))).toEqual({
      minElevationM: 905,
      maxElevationM: 2334,
      runsKm: { easy: 11, advanced: 2.8 },
      runs: { easy: 4, advanced: 1 },
      lifts: { chair_lift: 2, cable_car: 1 },
    });
  });

  it('ignores nordic runs and sums nothing across activities', () => {
    expect(toSkiAreaProfile(byId('c-multipolygon'))).toEqual({
      runsKm: { intermediate: 5 },
      runs: { intermediate: 3 },
    });
  });

  it('drops lift types with a zero or missing count', () => {
    const p = toSkiAreaProfile(
      withStats({ lifts: { byType: { platter: { count: 0 }, t_bar: {}, gondola: { count: 2 } } } }),
    );
    expect(p).toEqual({ lifts: { gondola: 2 } });
  });

  it('falls back to min/max over runs and lifts when top-level elevation is missing', () => {
    const p = toSkiAreaProfile(
      withStats({
        runs: { byActivity: {}, minElevation: 954.7, maxElevation: 2333.8 },
        lifts: { byType: {}, minElevation: 1010.2, maxElevation: 2400.6 },
      }),
    );
    expect(p).toEqual({ minElevationM: 955, maxElevationM: 2401 });
  });

  it('prefers finite top-level elevation over runs/lifts', () => {
    const p = toSkiAreaProfile(
      withStats({ minElevation: 1500.4, maxElevation: 1800.2, runs: { minElevation: 900, maxElevation: 2500 } }),
    );
    expect(p).toEqual({ minElevationM: 1500, maxElevationM: 1800 });
  });

  it('drops the elevation pair when min > max', () => {
    const p = toSkiAreaProfile(
      withStats({ minElevation: 2000, maxElevation: 1000, lifts: { byType: { gondola: { count: 1 } } } }),
    );
    expect(p).toEqual({ lifts: { gondola: 1 } });
  });

  const withPlaces = (feature, places) => ({ ...feature, properties: { ...feature.properties, places } });
  const enRegion = (region, code = 'AT') => ({
    iso3166_1Alpha2: code,
    localized: { en: { country: 'Austria', locality: null, region } },
  });

  it('toSkiAreaProfile adds the English region from places[].localized.en, first', () => {
    const p = toSkiAreaProfile(
      withPlaces(byId('b-point'), [{ iso3166_1Alpha2: 'AT' }, enRegion('  Tyrol '), enRegion('Salzburg')]),
    );
    expect(p).toEqual({ region: 'Tyrol', ...toSkiAreaProfile(byId('b-point')) });
    expect(Object.keys(p)[0]).toBe('region');
    expect(toSkiAreaProfile(withPlaces(byId('b-point'), [enRegion('   '), enRegion(null)]))).not.toHaveProperty(
      'region',
    );
  });

  it('toSkiAreaProfile returns {region} when statistics are missing', () => {
    expect(toSkiAreaProfile(withPlaces(byId('a-polygon'), [enRegion('Tyrol')]))).toEqual({ region: 'Tyrol' });
    expect(toSkiAreaProfile(withPlaces(withStats(undefined), [enRegion('Tyrol')]))).toEqual({ region: 'Tyrol' });
    const dead = withPlaces(byId('f-abandoned'), [enRegion('Tyrol')]);
    expect(toSkiAreaProfile(dead)).toBeNull();
  });

  it('is null for a feature toSkiArea rejects, an area without statistics or region, or nothing usable', () => {
    expect(toSkiAreaProfile(byId('f-abandoned'))).toBeNull();
    expect(toSkiAreaProfile(withStats(undefined))).toBeNull();
    expect(toSkiAreaProfile(byId('a-polygon'))).toBeNull();
    expect(
      toSkiAreaProfile(withStats({ lifts: { byType: { platter: { count: 0 } } }, runs: { byActivity: {} } })),
    ).toBeNull();
    expect(toSkiAreaProfile(null)).toBeNull();
    const dead = withStats({ minElevation: 1000, maxElevation: 2000 });
    expect(toSkiAreaProfile({ ...dead, properties: { ...dead.properties, status: 'disused' } })).toBeNull();
  });
});

describe('transformSkiAreaProfiles', () => {
  it('keys profiles by the transformSkiAreas ids, minus areas without a profile, in id order', () => {
    const profiles = transformSkiAreaProfiles(fixture);
    expect(Object.keys(profiles)).toEqual(['b-point', 'c-multipolygon']);
    const areaIds = transformSkiAreas(fixture).map((a) => a.id);
    expect(areaIds.filter((id) => toSkiAreaProfile(fixture.features.find((f) => f.properties.id === id)))).toEqual(
      Object.keys(profiles),
    );
  });

  it('dedupes by id, first wins', () => {
    const first = fixture.features.find((f) => f.properties.id === 'b-point');
    const dup = {
      ...first,
      properties: { ...first.properties, statistics: { lifts: { byType: { gondola: { count: 9 } } } } },
    };
    expect(transformSkiAreaProfiles({ features: [first, dup] })['b-point']).toEqual(toSkiAreaProfile(first));
    expect(transformSkiAreaProfiles({ features: [dup, first] })['b-point']).toEqual({ lifts: { gondola: 9 } });
  });

  it('returns {} for input without features', () => {
    expect(transformSkiAreaProfiles(null)).toEqual({});
    expect(transformSkiAreaProfiles({})).toEqual({});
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

describe('client bundle', () => {
  it('no src module imports englishName.js, pinyin-pro or scripts/', () => {
    const srcDir = join(dir, '..', 'src');
    const files = readdirSync(srcDir, { recursive: true }).filter(
      (f) => f.endsWith('.js') && !f.endsWith('englishName.js'),
    );
    expect(files.length).toBeGreaterThan(10);
    const offenders = files.filter((f) =>
      /from\s+['"][^'"]*(englishName|pinyin-pro|scripts\/)[^'"]*['"]|import\(\s*['"][^'"]*(englishName|pinyin-pro)/.test(
        readFileSync(join(srcDir, f), 'utf8'),
      ),
    );
    expect(offenders).toEqual([]);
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

  it('every originalName is non-Latin and its area name is Latin', () => {
    const withOriginal = dataset.filter((a) => 'originalName' in a);
    expect(withOriginal.length).toBeGreaterThan(900);
    const bad = withOriginal.filter(
      (a) => typeof a.originalName !== 'string' || isLatinText(a.originalName) || !isLatinText(a.name),
    );
    expect(bad).toEqual([]);
  });

  it('every website is a normalised http(s) URL', () => {
    const withWebsite = dataset.filter((a) => 'website' in a);
    expect(withWebsite.length).toBeGreaterThan(0);
    expect(withWebsite.filter((a) => websiteUrl(a.website) !== a.website)).toEqual([]);
  });

  it('keeps the region out of the overview chunk', () => {
    expect(dataset.some((a) => 'region' in a)).toBe(false);
  });

  it('shows Уязы-Тау as Uyazy-Tau and leaves Nordkette unchanged', () => {
    expect(dataset.find((a) => a.originalName === 'Уязы-Тау')?.name).toBe('Uyazy-Tau');
    const nordkette = dataset.find((a) => a.name === 'Nordkette');
    expect(nordkette).toBeDefined();
    expect(nordkette).not.toHaveProperty('originalName');
  });

  it('keeps at most 13 names in a non-Latin script (the Dec 2026 regeneration)', () => {
    expect(dataset.filter((a) => !isLatinText(a.name)).length).toBeLessThanOrEqual(13);
  });
});

describe('bundled profiles src/data/skiAreaProfiles.json', () => {
  const loadProfiles = () => JSON.parse(readFileSync(PROFILES_PATH, 'utf8'));

  it('stays within the 1.2 MB budget', () => {
    expect(statSync(PROFILES_PATH).size).toBeLessThanOrEqual(1_200_000);
  });

  it('carries the English region as a non-empty string', () => {
    const regions = Object.values(loadProfiles())
      .map((p) => p.region)
      .filter((r) => r !== undefined);
    expect(regions.length).toBeGreaterThan(4000);
    expect(regions.every((r) => typeof r === 'string' && r.trim() === r && r !== '')).toBe(true);
  });

  it('is keyed by ids from skiAreas.json and covers at least half of the areas', () => {
    const profiles = loadProfiles();
    const ids = new Set(dataset.map((a) => a.id));
    const keys = Object.keys(profiles);
    expect(keys.every((k) => ids.has(k))).toBe(true);
    expect(keys.length).toBeGreaterThanOrEqual(dataset.length / 2);
  });

  it('has an area within 50 km of Innsbruck with runsKm and maxElevationM', () => {
    const profiles = loadProfiles();
    const near = skiAreasWithin(dataset, INNSBRUCK);
    expect(near.some((a) => profiles[a.id]?.runsKm && Number.isFinite(profiles[a.id]?.maxElevationM))).toBe(true);
  });

  it('bundled skiAreas elevationM is the profile midpoint for every area (Nordkette 1568)', () => {
    const profiles = loadProfiles();
    const bad = [];
    for (const a of dataset) {
      const p = profiles[a.id];
      const expected = midElevationM(p?.minElevationM, p?.maxElevationM);
      if (a.elevationM !== expected) bad.push(`${a.id} ${a.elevationM} vs ${expected}`);
    }
    expect(bad.slice(0, 5)).toEqual([]);
    expect(dataset.find((a) => a.id === '05f2a87af29f8bfb62a2f603adca4b58fd9bc94b').elevationM).toBe(1568);
  });

  it('bundled skiAreas runs/lifts agree with skiAreaProfiles for every area', () => {
    const profiles = loadProfiles();
    const sum = (o) => Object.values(o ?? {}).reduce((s, n) => s + n, 0);
    const bad = [];
    for (const a of dataset) {
      // A region-only profile (no statistics) carries no counts, like an area without a profile.
      const { region: _region, ...stats } = profiles[a.id] ?? {};
      const p = Object.keys(stats).length > 0 ? stats : undefined;
      if (a.runs !== sum(p?.runs)) bad.push(`${a.id} runs ${a.runs} vs ${sum(p?.runs)}`);
      if (p && a.lifts !== sum(p.lifts)) bad.push(`${a.id} lifts ${a.lifts} vs ${sum(p.lifts)}`);
    }
    expect(bad).toEqual([]);
  });
});

const stripWebsites = (geojson) => ({
  ...geojson,
  features: geojson.features.map((f) => {
    const { websites, ...properties } = f.properties;
    return { ...f, properties };
  }),
});

const deepFreeze = (value) => {
  if (value && typeof value === 'object') Object.values(value).forEach(deepFreeze);
  return Object.freeze(value);
};

describe('mergeWebsites', () => {
  const stripped = () => transformSkiAreas(stripWebsites(fixture));
  const feature = (properties) => ({
    type: 'Feature',
    properties: { activities: ['downhill'], name: 'X', ...properties },
    geometry: { type: 'Point', coordinates: [11, 47] },
  });

  it('agrees with a full transform, keys in the same order', () => {
    const nameOf = (name) => ({ display: name, original: 'Пик' });
    for (const options of [{}, { nameOf }]) {
      const base = transformSkiAreas(stripWebsites(fixture), options);
      const full = transformSkiAreas(fixture, options);
      const merged = mergeWebsites(base, fixture);
      expect(JSON.stringify(merged.areas)).toBe(JSON.stringify(full));
      expect(merged.withWebsite).toBe(full.filter((a) => a.website).length);
      expect(merged.unmatched).toBe(0);
    }
  });

  it('changes only website, keeps the order and does not mutate its input', () => {
    const base = deepFreeze(stripped().reverse());
    const { areas } = mergeWebsites(base, deepFreeze(structuredClone(fixture)));
    expect(areas.map(({ website, ...rest }) => rest)).toEqual(base);
    expect(areas).not.toBe(base);
    expect(areas.every((a, i) => a !== base[i])).toBe(true);
  });

  it('returns an id missing upstream without a website and counts it, dropping a stale one', () => {
    const base = [
      { id: 'gone', name: 'Gone', lat: 1, lon: 2, website: 'https://stale.example/' },
      { id: 'a-polygon', name: 'Polygon Pistes', lat: 47, lon: 11, website: 'https://stale.example/' },
    ];
    expect(mergeWebsites(base, fixture)).toEqual({
      areas: [
        { id: 'gone', name: 'Gone', lat: 1, lon: 2 },
        { id: 'a-polygon', name: 'Polygon Pistes', lat: 47, lon: 11 },
      ],
      withWebsite: 0,
      unmatched: 1,
    });
  });

  it('is idempotent', () => {
    const once = mergeWebsites(stripped(), fixture);
    expect(mergeWebsites(once.areas, fixture)).toEqual(once);
  });

  it('takes the website from the first usable feature only', () => {
    const geojson = {
      features: [feature({ id: 'x', status: 'abandoned', websites: ['https://old.example/'] }), feature({ id: 'x' })],
    };
    const { areas } = mergeWebsites([{ id: 'x', name: 'X', lat: 47, lon: 11 }], geojson);
    expect(areas[0]).not.toHaveProperty('website');
    expect(transformSkiAreas(geojson)[0]).not.toHaveProperty('website');
  });

  it('rejects a non-array', () => {
    expect(() => mergeWebsites({}, fixture)).toThrow(new TypeError('mergeWebsites: areas must be an array'));
  });
});

describe('scripts/update-resorts.mjs', () => {
  const runWebsitesOnly = (tmp, input) =>
    spawnSync(
      process.execPath,
      [
        SCRIPT_PATH,
        '--input',
        input,
        '--websites-only',
        '--output',
        join(tmp, 'out.json'),
        '--profiles-output',
        join(tmp, 'profiles.json'),
        '--no-wikidata',
        '--wikidata-cache',
        join(tmp, 'labels.json'),
      ],
      { encoding: 'utf8' },
    );

  it('--websites-only adds the websites to the existing file and leaves the profiles alone', () => {
    const tmp = mkdtempSync(join(tmpdir(), 'ski-areas-'));
    try {
      const out = join(tmp, 'out.json');
      const profilesOut = join(tmp, 'profiles.json');
      writeFileSync(out, `${JSON.stringify(transformSkiAreas(stripWebsites(fixture)))}\n`);
      writeFileSync(profilesOut, 'sentinel');
      const before = statSync(profilesOut).mtimeMs;
      const result = runWebsitesOnly(tmp, FIXTURE_PATH);
      expect(result.status, result.stderr).toBe(0);
      expect(readFileSync(out, 'utf8')).toBe(`${JSON.stringify(transformSkiAreas(fixture))}\n`);
      expect(readFileSync(profilesOut, 'utf8')).toBe('sentinel');
      expect(statSync(profilesOut).mtimeMs).toBe(before);
      expect(existsSync(join(tmp, 'labels.json'))).toBe(false);
      expect(result.stdout).toMatch(/Added websites to 2 of 4 ski areas \(0 not found upstream\)/);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });

  it.each([
    ['missing', undefined],
    ['not an array', '{"a":1}\n'],
    ['not JSON', 'nonsense'],
  ])('--websites-only refuses a base file that is %s, before reading the input', (_label, base) => {
    const tmp = mkdtempSync(join(tmpdir(), 'ski-areas-'));
    try {
      const out = join(tmp, 'out.json');
      if (base !== undefined) writeFileSync(out, base);
      const result = runWebsitesOnly(tmp, join(tmp, 'no-such-input.geojson'));
      expect(result.status).not.toBe(0);
      expect(result.stderr).toContain(`--websites-only needs an existing ski areas file at ${out}`);
      if (base === undefined) expect(existsSync(out)).toBe(false);
      else expect(readFileSync(out, 'utf8')).toBe(base);
      expect(existsSync(join(tmp, 'profiles.json'))).toBe(false);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('writes the transformed fixture with --input/--output', () => {
    const tmp = mkdtempSync(join(tmpdir(), 'ski-areas-'));
    try {
      const out = join(tmp, 'out.json');
      const profilesOut = join(tmp, 'profiles.json');
      execFileSync(
        process.execPath,
        [
          SCRIPT_PATH,
          '--input',
          FIXTURE_PATH,
          '--output',
          out,
          '--profiles-output',
          profilesOut,
          '--no-wikidata',
          '--wikidata-cache',
          join(tmp, 'labels.json'),
        ],
        {
          stdio: 'pipe',
        },
      );
      const text = readFileSync(out, 'utf8');
      expect(text.endsWith('\n')).toBe(true);
      expect(JSON.parse(text)).toEqual(transformSkiAreas(fixture));
      expect(text).toBe(`${JSON.stringify(transformSkiAreas(fixture))}\n`);
      expect(readFileSync(profilesOut, 'utf8')).toBe(`${JSON.stringify(transformSkiAreaProfiles(fixture))}\n`);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('writes English names, originalName, region and prints coverage and size, offline with --no-wikidata', () => {
    const tmp = mkdtempSync(join(tmpdir(), 'ski-areas-'));
    try {
      const place = (code, region) => ({
        iso3166_1Alpha2: code,
        localized: { en: { country: code, locality: null, region } },
      });
      const feature = (id, name, places, extra = {}) => ({
        type: 'Feature',
        properties: { id, name, status: 'operating', activities: ['downhill'], places, ...extra },
        geometry: { type: 'Point', coordinates: [90, 45] },
      });
      const geojson = {
        type: 'FeatureCollection',
        features: [
          feature('a-ru', 'Уязы-Тау', [place('RU', 'Bashkortostan')]),
          feature('b-cn', '万龙滑雪场', [place('CN', 'Hebei')]),
          feature('c-jp', '祇園山', [place('JP', 'Kyoto Prefecture')], { wikidataID: 'Q999' }),
          feature('d-jp', '神楽', [place('JP', 'Niigata Prefecture')], { wikidataID: 'Q1000' }),
          feature('e-at', 'Nordkette', [place('AT', 'Tyrol')]),
        ],
      };
      const input = join(tmp, 'in.geojson');
      writeFileSync(input, JSON.stringify(geojson));
      const out = join(tmp, 'out.json');
      const profilesOut = join(tmp, 'profiles.json');
      const cache = join(tmp, 'labels.json');
      const cacheText = '{\n  "Q1000": "Kagura Ski Area"\n}\n';
      writeFileSync(cache, cacheText);
      writeFileSync(out, '[]\n');
      const run = () =>
        spawnSync(
          process.execPath,
          [
            SCRIPT_PATH,
            '--input',
            input,
            '--output',
            out,
            '--profiles-output',
            profilesOut,
            '--no-wikidata',
            '--wikidata-cache',
            cache,
          ],
          {
            encoding: 'utf8',
            env: {
              ...process.env,
              NODE_USE_ENV_PROXY: '',
              HTTPS_PROXY: '',
              https_proxy: '',
              HTTP_PROXY: '',
              http_proxy: '',
            },
          },
        );
      const res = run();
      expect(res.stderr).toBe('');
      expect(res.status).toBe(0);
      const areas = JSON.parse(readFileSync(out, 'utf8'));
      const byId = Object.fromEntries(areas.map((a) => [a.id, a]));
      expect(byId['a-ru']).toMatchObject({ name: 'Uyazy-Tau', originalName: 'Уязы-Тау', country: 'RU' });
      expect(byId['b-cn']).toMatchObject({ name: 'Wanlong Ski Resort', originalName: '万龙滑雪场' });
      expect(byId['c-jp'].name).toBe('祇園山');
      expect(byId['c-jp']).not.toHaveProperty('originalName');
      expect(byId['d-jp']).toMatchObject({ name: 'Kagura Ski Area', originalName: '神楽' });
      expect(byId['e-at']).toEqual({ id: 'e-at', name: 'Nordkette', lat: 45, lon: 90, country: 'AT' });
      expect(areas.some((a) => 'region' in a)).toBe(false);
      const profiles = JSON.parse(readFileSync(profilesOut, 'utf8'));
      expect(profiles['a-ru']).toEqual({ region: 'Bashkortostan' });
      expect(profiles['e-at']).toEqual({ region: 'Tyrol' });
      expect(res.stdout).toMatch(/Wrote 5 ski areas \(\d+ bytes, \+\d+ vs previous\)/);
      expect(res.stdout).toMatch(/Wrote 5 ski-area profiles \(\d+ bytes, no previous file\)/);
      expect(res.stdout).toMatch(
        /Names: 5 areas, 3 shown in English\/Latin with the original kept, 1 kept in the original script/,
      );
      expect(res.stdout).toMatch(/Kept non-Latin by country: JP 1/);
      expect(res.stdout).toMatch(/Wikidata: 2 ids needed, 1 labels found \(0 fetched now\)/);
      expect(readFileSync(cache, 'utf8')).toBe(cacheText);
      const again = run();
      expect(again.status).toBe(0);
      expect(again.stdout).toMatch(/bytes, ±0 vs previous/);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('does not create the Wikidata cache with --no-wikidata when it is absent', () => {
    const tmp = mkdtempSync(join(tmpdir(), 'ski-areas-'));
    try {
      const cache = join(tmp, 'labels.json');
      const res = spawnSync(
        process.execPath,
        [
          SCRIPT_PATH,
          '--input',
          FIXTURE_PATH,
          '--output',
          join(tmp, 'o.json'),
          '--profiles-output',
          join(tmp, 'p.json'),
          '--no-wikidata',
          '--wikidata-cache',
          cache,
        ],
        { encoding: 'utf8' },
      );
      expect(res.status).toBe(0);
      expect(existsSync(cache)).toBe(false);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('exits 1 and writes nothing when the profiles exceed 1.2 MB', () => {
    const tmp = mkdtempSync(join(tmpdir(), 'ski-areas-'));
    try {
      const difficulties = ['novice', 'easy', 'intermediate', 'advanced', 'expert', 'freeride', 'extreme', 'other'];
      const liftTypes = [
        'chair_lift',
        'gondola',
        'cable_car',
        't-bar',
        'platter',
        'rope_tow',
        'magic_carpet',
        'funicular',
      ];
      const features = Array.from({ length: 4000 }, (_, i) => ({
        type: 'Feature',
        properties: {
          id: `area-${String(i).padStart(5, '0')}`,
          name: `Area ${i}`,
          statistics: {
            minElevation: 1000.4,
            maxElevation: 2500.6,
            lifts: { byType: Object.fromEntries(liftTypes.map((t) => [t, { count: 12 }])) },
            runs: {
              byActivity: {
                downhill: {
                  byDifficulty: Object.fromEntries(difficulties.map((d) => [d, { count: 12, lengthInKm: 12.34 }])),
                },
              },
            },
          },
        },
        geometry: { type: 'Point', coordinates: [11, 47] },
      }));
      const input = join(tmp, 'big.geojson');
      writeFileSync(input, JSON.stringify({ type: 'FeatureCollection', features }));
      const out = join(tmp, 'out.json');
      const profilesOut = join(tmp, 'profiles.json');
      const res = spawnSync(
        process.execPath,
        [
          SCRIPT_PATH,
          '--input',
          input,
          '--output',
          out,
          '--profiles-output',
          profilesOut,
          '--no-wikidata',
          '--wikidata-cache',
          join(tmp, 'labels.json'),
        ],
        {
          encoding: 'utf8',
        },
      );
      expect(res.status).toBe(1);
      expect(res.stderr).toMatch(/skiAreaProfiles\.json is \d+ bytes, over the 1\.2 MB budget/);
      expect(() => statSync(profilesOut)).toThrow();
      expect(() => statSync(out)).toThrow();
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });
});
