import { describe, it, expect } from 'vitest';
import { GOOGLE_MAPS_DIRECTIONS, websiteUrl, firstWebsite, directionsUrl } from '../src/lib/resortLinks.js';

describe('websiteUrl', () => {
  it.each([
    ['https://www.nordkette.com/', 'https://www.nordkette.com/'],
    ['http://x.cz/path?q=1', 'http://x.cz/path?q=1'],
    ['  https://a.cz/  ', 'https://a.cz/'],
    ['https://Example.COM', 'https://example.com/'],
  ])('accepts %s', (value, expected) => {
    expect(websiteUrl(value)).toBe(expected);
  });

  it.each([
    'skimu.cz',
    'hhttps://www.hochfellnseilbahn.de/',
    'Montage Mountain Ski Resort',
    'javascript:alert(1)',
    'data:text/html,x',
    'ftp://a.b/',
    'https://user:pw@a.com/',
    'https://user@a.com/',
    'http://localhost/',
    '',
    null,
    undefined,
    42,
    {},
  ])('rejects %j', (value) => {
    expect(websiteUrl(value)).toBeNull();
  });
});

describe('firstWebsite', () => {
  it('skips junk and returns the first valid entry', () => {
    expect(firstWebsite(['skimu.cz', 'https://a.cz/', 'https://b.cz/'])).toBe('https://a.cz/');
  });

  it.each([[[]], [['junk']], [undefined], ['https://a.cz']])('is undefined for %j', (websites) => {
    expect(firstWebsite(websites)).toBeUndefined();
  });
});

describe('directionsUrl', () => {
  const BASE = `${GOOGLE_MAPS_DIRECTIONS}&destination=`;

  it('sends the coordinates as the only destination', () => {
    expect(directionsUrl({ lat: 47.29295, lon: 11.39104 })).toBe(
      'https://www.google.com/maps/dir/?api=1&destination=47.29295%2C11.39104',
    );
  });

  it('rounds to 5 decimals and never writes -0', () => {
    expect(directionsUrl({ lat: -0.000001, lon: 11.123456789 })).toBe(`${BASE}0%2C11.12346`);
  });

  it.each([
    null,
    undefined,
    'x',
    {},
    { lat: 47 },
    { lat: NaN, lon: 11 },
    { lat: 91, lon: 11 },
    { lat: 47, lon: -181 },
    { lat: '47', lon: 11 },
  ])('is null for %j', (resort) => {
    expect(directionsUrl(resort)).toBeNull();
  });

  it('depends on nothing but lat and lon', () => {
    const bare = directionsUrl({ lat: 47, lon: 11 });
    const full = directionsUrl({ lat: 47, lon: 11, name: 'N', id: 'i', distanceKm: 4, source: 'osm' });
    expect(full).toBe(bare);
    expect(full).not.toMatch(/origin=|waypoints=|travelmode=/);
  });
});
