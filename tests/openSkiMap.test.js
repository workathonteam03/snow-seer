import { describe, it, expect } from 'vitest';
import { openSkiMapUrl } from '../src/lib/openSkiMap.js';

const ID = '0018ac9167d2eb926dddd7c3e295025348af7ef3';

describe('openSkiMapUrl', () => {
  it('links an OpenSkiMap area by id', () => {
    expect(openSkiMapUrl({ id: ID, source: 'openskimap', lat: 1, lon: 2 })).toBe(`https://openskimap.org/?obj=${ID}`);
  });
  it('encodes the id', () => {
    expect(openSkiMapUrl({ id: 'a b&c/#?', source: 'openskimap' })).toBe(
      'https://openskimap.org/?obj=a%20b%26c%2F%23%3F',
    );
  });
  it('uses coordinates for Overpass resorts, never obj=', () => {
    const url = openSkiMapUrl({ id: 'osm-way-123', source: 'osm', lat: 47.123456789, lon: -0.000001 });
    expect(url).toBe('https://openskimap.org/#13/47.12346/0');
    expect(url).not.toContain('obj=');
  });
  it('falls back to coordinates for osm- or empty ids', () => {
    expect(openSkiMapUrl({ id: 'osm-x', source: 'openskimap', lat: 1, lon: 2 })).toBe('https://openskimap.org/#13/1/2');
    expect(openSkiMapUrl({ id: ' ', source: 'openskimap', lat: 1, lon: 2 })).toBe('https://openskimap.org/#13/1/2');
  });
  it('returns null for bad input', () => {
    for (const r of [
      null,
      undefined,
      {},
      { lat: '1', lon: 2 },
      { lat: NaN, lon: 2 },
      { lat: 91, lon: 2 },
      { lat: 1, lon: 181 },
    ]) {
      expect(openSkiMapUrl(r)).toBeNull();
    }
  });
});
