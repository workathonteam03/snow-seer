import { describe, it, expect, vi, afterEach } from 'vitest';
import { resortFacts, countLabel, countryName } from '../src/lib/resortFacts.js';

afterEach(() => vi.unstubAllGlobals());

describe('resortFacts', () => {
  it('maps a full record', () => {
    expect(resortFacts({ country: 'AT', lifts: 12, runs: 34 })).toEqual({ country: { code: 'AT', name: 'Austria' }, lifts: 12, runs: 34 });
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
    vi.stubGlobal('Intl', { DisplayNames: class { constructor() { throw new Error('x'); } } });
    expect(countryName('fr')).toBe('FR');
  });
  it('countLabel pluralises', () => {
    expect(countLabel(1, 'lift', 'lifts')).toBe('1 lift');
    expect(countLabel(0, 'lift', 'lifts')).toBe('0 lifts');
  });
});
