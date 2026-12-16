import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { buildOverpassQuery, parseOverpass, rankResorts, OverpassParseError } from '../src/lib/osm.js';

const sample = JSON.parse(readFileSync(new URL('./fixtures/overpass-sample.json', import.meta.url), 'utf8'));
const INNSBRUCK = { lat: 47.2692, lon: 11.4041 };

describe('buildOverpassQuery', () => {
  it('equals the spec template with the coordinates and around:50000', () => {
    expect(buildOverpassQuery(47.2692, 11.4041)).toBe(
      [
        '[out:json][timeout:25];',
        '(',
        '  node["sport"="skiing"](around:50000, 47.2692, 11.4041);',
        '  way["sport"="skiing"](around:50000, 47.2692, 11.4041);',
        ');',
        'out center;',
      ].join('\n'),
    );
  });

  it('substitutes a custom radius', () => {
    expect(buildOverpassQuery(1, 2, 10000)).toContain('(around:10000, 1, 2)');
  });
});

describe('parseOverpass', () => {
  const resorts = parseOverpass(sample);
  const byId = Object.fromEntries(resorts.map((r) => [r.id, r]));

  it('uses lat/lon for nodes and center for ways', () => {
    expect(byId['osm-node-1']).toEqual({
      id: 'osm-node-1',
      name: 'Nordkette',
      lat: 47.3075,
      lon: 11.3797,
      source: 'osm',
    });
    expect(byId['osm-way-2']).toMatchObject({ name: 'Axamer Lizum', lat: 47.195, lon: 11.3017 });
  });

  it('skips nameless, whitespace-only and coordinate-less elements', () => {
    expect(byId['osm-node-3']).toBeUndefined();
    expect(byId['osm-node-4']).toBeUndefined();
    expect(byId['osm-way-5']).toBeUndefined();
  });

  it('trims names', () => {
    expect(byId['osm-node-9'].name).toBe('Glungezer');
  });

  it('collapses duplicate ids and ignores relations', () => {
    expect(resorts.map((r) => r.id)).toEqual(['osm-node-1', 'osm-way-2', 'osm-way-6', 'osm-node-7', 'osm-node-9']);
  });

  it('throws OverpassParseError on malformed input', () => {
    expect(() => parseOverpass(null)).toThrow(OverpassParseError);
    expect(() => parseOverpass('oops')).toThrow(OverpassParseError);
    expect(() => parseOverpass({ remark: 'runtime error' })).toThrow(OverpassParseError);
  });

  it('returns [] for an empty elements array', () => {
    expect(parseOverpass({ elements: [] })).toEqual([]);
  });

  it('throws OverpassParseError on a runtime-error remark with an empty elements array', () => {
    const json = { remark: 'runtime error: Query timed out in "query" at line 3 after 26 seconds.', elements: [] };
    expect(() => parseOverpass(json)).toThrow(OverpassParseError);
    expect(() => parseOverpass(json)).toThrow(/^Overpass remark: runtime error/);
  });

  it('throws OverpassParseError on a remark even when elements are present', () => {
    expect(() => parseOverpass({ ...sample, remark: 'runtime error: out of memory' })).toThrow(OverpassParseError);
  });

  it('ignores an empty remark string', () => {
    expect(parseOverpass({ ...sample, remark: '  ' })).toEqual(resorts);
  });
});

describe('rankResorts', () => {
  it('keeps the nearer of two same-named features and sorts ascending by distance', () => {
    const ranked = rankResorts(parseOverpass(sample), INNSBRUCK);
    const patscher = ranked.filter((r) => r.name.toLowerCase().trim() === 'patscherkofel');
    expect(patscher).toHaveLength(1);
    expect(patscher[0].id).toBe('osm-way-6');
    const distances = ranked.map((r) => r.distanceKm);
    expect([...distances].sort((a, b) => a - b)).toEqual(distances);
    expect(ranked).toHaveLength(4);
  });

  it('caps at the limit', () => {
    const many = Array.from({ length: 20 }, (_, i) => ({
      id: `osm-node-${i}`,
      name: `Resort ${i}`,
      lat: 47 + i * 0.01,
      lon: 11,
      source: 'osm',
    }));
    const ranked = rankResorts(many, { lat: 47, lon: 11 }, 12);
    expect(ranked).toHaveLength(12);
    expect(ranked[0].name).toBe('Resort 0');
    expect(ranked[11].name).toBe('Resort 11');
  });

  it('breaks distance ties by name and does not mutate the input', () => {
    const input = [
      { id: 'b', name: 'Beta', lat: 47, lon: 11 },
      { id: 'a', name: 'Alpha', lat: 47, lon: 11 },
    ];
    const copy = structuredClone(input);
    expect(rankResorts(input, { lat: 47, lon: 11 }).map((r) => r.id)).toEqual(['a', 'b']);
    expect(input).toEqual(copy);
  });
});
