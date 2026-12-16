import { describe, it, expect, vi, afterEach } from 'vitest';
import { resortFacts, countLabel, countryName, liftsRunsLabel } from '../src/lib/resortFacts.js';

afterEach(() => vi.unstubAllGlobals());

describe('resortFacts', () => {
  it('maps a full record', () => {
    expect(resortFacts({ country: 'AT', lifts: 12, runs: 34 })).toEqual({
      country: { code: 'AT', name: 'Austria' },
      lifts: 12,
      runs: 34,
    });
  });
  it('keeps zero, omits invalid counts', () => {
    expect(resortFacts({ lifts: 0, runs: 0 })).toEqual({ lifts: 0, runs: 0 });
    expect(resortFacts({ lifts: NaN, runs: -1 })).toEqual({});
    expect(resortFacts({ lifts: '3', runs: 2.5 })).toEqual({});
  });
  it('omits bad country codes; Overpass gives {}', () => {
    for (const country of ['AUT', '', 42]) expect(resortFacts({ country })).toEqual({});
    expect(resortFacts({ id: 'osm-way-1', source: 'osm' })).toEqual({});
    expect(resortFacts(null)).toEqual({});
  });
  it('falls back to the code when Intl throws', () => {
    vi.stubGlobal('Intl', {
      DisplayNames: class {
        constructor() {
          throw new Error('x');
        }
      },
    });
    expect(countryName('fr')).toBe('FR');
  });
  it('countLabel pluralises', () => {
    expect(countLabel(1, 'lift', 'lifts')).toBe('1 lift');
    expect(countLabel(0, 'lift', 'lifts')).toBe('0 lifts');
  });
});

describe('liftsRunsLabel', () => {
  it('joins both counts', () => {
    expect(liftsRunsLabel({ lifts: 18, runs: 55 })).toBe('18 lifts · 55 runs');
  });
  it('uses singular forms', () => {
    expect(liftsRunsLabel({ lifts: 1, runs: 1 })).toBe('1 lift · 1 run');
  });
  it('keeps zero', () => {
    expect(liftsRunsLabel({ lifts: 0, runs: 0 })).toBe('0 lifts · 0 runs');
  });
  it('shows only the known part', () => {
    expect(liftsRunsLabel({ lifts: 12 })).toBe('12 lifts');
    expect(liftsRunsLabel({ runs: 34 })).toBe('34 runs');
  });
  it('is null when nothing is known', () => {
    for (const r of [{}, { id: 'osm-way-1', source: 'osm' }, null, undefined]) expect(liftsRunsLabel(r)).toBeNull();
  });
  it('treats invalid counts as unknown', () => {
    expect(liftsRunsLabel({ lifts: NaN, runs: -1 })).toBeNull();
    expect(liftsRunsLabel({ lifts: '3', runs: 2.5 })).toBeNull();
    expect(liftsRunsLabel({ lifts: '3', runs: 4 })).toBe('4 runs');
  });
});
