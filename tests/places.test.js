import { describe, it, expect } from 'vitest';
import {
  stVariant,
  normalizePlaceName,
  mergePlaces,
  sameNamePlaces,
  rankPlaces,
  distinctLabels,
  searchOutcome,
} from '../src/lib/places.js';

const place = (id, name, lat, lon, over = {}) => ({
  id,
  name,
  label: name,
  admin1: null,
  admin2: null,
  country: null,
  lat,
  lon,
  ...over,
});
const ids = (places) => places.map((p) => p.id);

describe('stVariant', () => {
  it.each([
    ['St. Anton', 'St Anton'],
    ['St Moritz', 'St. Moritz'],
    ['st. moritz', 'st moritz'],
    ['Bad St. Leonhard', 'Bad St Leonhard'],
  ])('%s → %s', (query, expected) => {
    expect(stVariant(query)).toBe(expected);
  });

  it.each(['Stuttgart', 'Gstaad', 'Munich', 'St'])('%s has no variant', (query) => {
    expect(stVariant(query)).toBeNull();
  });
});

describe('normalizePlaceName', () => {
  it('treats Saint, St. and St as the same, and ignores diacritics', () => {
    expect(normalizePlaceName('Saint Anton')).toBe(normalizePlaceName('St. Anton'));
    expect(normalizePlaceName('St Anton')).toBe(normalizePlaceName('St. Anton'));
    expect(normalizePlaceName('Sölden')).toBe(normalizePlaceName('Solden'));
  });

  it('keeps a longer name different', () => {
    expect(normalizePlaceName('St. Moritz-Bad')).not.toBe(normalizePlaceName('St. Moritz'));
  });
});

describe('mergePlaces', () => {
  it('de-duplicates by id, keeping the first occurrence in order', () => {
    const merged = mergePlaces([
      [place(1, 'A', 0, 0), place(2, 'B', 10, 10)],
      [place(2, 'B again', 20, 20), place(3, 'C', 30, 30)],
    ]);
    expect(ids(merged)).toEqual([1, 2, 3]);
    expect(merged[1].name).toBe('B');
  });

  it('collapses a same-label result within 10 km and keeps a far one', () => {
    const label = 'Zermatt, Valais, Switzerland';
    const merged = mergePlaces([
      [
        place(1, 'Zermatt', 46.0207, 7.7491, { label }),
        place(2, 'Zermatt', 46.0293, 7.7533, { label }),
        place(3, 'Zermatt', 47.0, 7.7491, { label }),
      ],
    ]);
    expect(ids(merged)).toEqual([1, 3]);
  });

  it('never treats null ids as equal', () => {
    expect(mergePlaces([[place(null, 'A', 0, 0), place(null, 'B', 0, 0)]])).toHaveLength(2);
  });
});

describe('sameNamePlaces', () => {
  it('keeps only exact-name matches when there are any', () => {
    const places = [place(1, 'Vail', 0, 0), place(2, 'Vailoa', 0, 0), place(3, 'Vailly', 0, 0), place(4, 'Vail', 1, 1)];
    expect(ids(sameNamePlaces(places, 'vail'))).toEqual([1, 4]);
    const anton = [
      place(1, 'St. Anton', 0, 0),
      place(2, 'St. Antoni', 0, 0),
      place(3, 'Saint Anton', 0, 0),
      place(4, 'St Anton Heliport', 0, 0),
    ];
    expect(ids(sameNamePlaces(anton, 'St. Anton'))).toEqual([1, 3]);
  });

  it('keeps everything when nothing has the exact name', () => {
    const places = [place(1, 'Innsbruck', 0, 0), place(2, 'Innsbruck Airport', 0, 0)];
    expect(sameNamePlaces(places, 'Innsbr')).toEqual(places);
  });
});

describe('rankPlaces', () => {
  const vailAz = place('az', 'Vail', 32.0479, -110.7112);
  const vailCo = place('co', 'Vail', 39.6403, -106.3742);
  const queenstownZa = place('za', 'Queenstown', -31.8976, 26.8753);
  const queenstownNz = place('nz', 'Queenstown', -45.0312, 168.6626);
  const areas = [
    { lat: 39.64, lon: -106.37 },
    { lat: -45.09, lon: 168.81 },
  ];

  it('puts ski-nearby places first, stable within each group', () => {
    const input = [vailAz, queenstownZa, vailCo, queenstownNz];
    expect(ids(rankPlaces(input, areas))).toEqual(['co', 'nz', 'az', 'za']);
    expect(ids(input)).toEqual(['az', 'za', 'co', 'nz']);
  });

  it.each([null, []])('keeps the input order without areas (%s)', (none) => {
    expect(ids(rankPlaces([vailAz, vailCo], none))).toEqual(['az', 'co']);
  });

  it('counts an area 24 km away as nearby and one 30 km away as not', () => {
    const degrees = (km) => km / 111.195;
    const far = place('far', 'X', 0, 0);
    const near = place('near', 'X', 0, 90);
    const spots = [
      { lat: degrees(30), lon: 0 },
      { lat: degrees(24), lon: 90 },
    ];
    expect(ids(rankPlaces([far, near], spots))).toEqual(['near', 'far']);
  });
});

describe('distinctLabels', () => {
  it('adds admin2 to labels that collide and keeps only label, lat and lon', () => {
    const shared = { label: 'Vail, Iowa, United States', admin1: 'Iowa', country: 'United States' };
    const res = distinctLabels([
      place(1, 'Vail', 1, 2, { ...shared, admin2: 'Crawford' }),
      place(2, 'Vail', 3, 4, shared),
      place(3, 'Vail', 5, 6, { label: 'Vail, Colorado, United States' }),
    ]);
    expect(res).toEqual([
      { label: 'Vail, Crawford, Iowa, United States', lat: 1, lon: 2 },
      { label: 'Vail, Iowa, United States', lat: 3, lon: 4 },
      { label: 'Vail, Colorado, United States', lat: 5, lon: 6 },
    ]);
  });
});

describe('searchOutcome', () => {
  const a = { label: 'A', lat: 1, lon: 2 };
  const b = { label: 'B', lat: 3, lon: 4 };

  it('no place: the not-found error', () => {
    expect(searchOutcome('xyz', [])).toEqual({
      patch: { locationMatches: null, geocodeError: 'No place found for "xyz".' },
      single: null,
    });
  });

  it('one place: listed and single', () => {
    expect(searchOutcome('a', [a])).toEqual({
      patch: { locationMatches: { query: 'a', places: [a] }, geocodeError: null },
      single: a,
    });
  });

  it('two places: listed, nothing single', () => {
    expect(searchOutcome('a', [a, b])).toEqual({
      patch: { locationMatches: { query: 'a', places: [a, b] }, geocodeError: null },
      single: null,
    });
  });
});
