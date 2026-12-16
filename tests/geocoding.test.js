import { describe, it, expect } from 'vitest';
import { geocodeCity } from '../src/api/geocoding.js';
import { routedFetch, jsonResponse } from './helpers/fakeFetch.js';

describe('geocodeCity', () => {
  it('encodes the name and returns label and coordinates of the first result', async () => {
    const fetchImpl = routedFetch({
      geocoding: () =>
        jsonResponse({ results: [{ name: 'Munich', admin1: 'Bavaria', country: 'Germany', latitude: 48.1374, longitude: 11.5755 }] }),
    });
    const res = await geocodeCity('München', { fetchImpl });
    const url = new URL(fetchImpl.calls[0].url);
    expect(fetchImpl.calls[0].url).toContain('name=M%C3%BCnchen');
    expect(`${url.origin}${url.pathname}`).toBe('https://geocoding-api.open-meteo.com/v1/search');
    expect(url.searchParams.get('count')).toBe('1');
    expect(url.searchParams.get('language')).toBe('en');
    expect(url.searchParams.get('format')).toBe('json');
    expect(res).toEqual({ name: 'Munich', label: 'Munich, Bavaria, Germany', lat: 48.1374, lon: 11.5755 });
  });

  it('filters empty label parts', async () => {
    const fetchImpl = routedFetch({
      geocoding: () => jsonResponse({ results: [{ name: 'Vaduz', admin1: '', country: 'Liechtenstein', latitude: 47.14, longitude: 9.52 }] }),
    });
    expect((await geocodeCity('Vaduz', { fetchImpl })).label).toBe('Vaduz, Liechtenstein');
  });

  it('returns null when results are empty or missing', async () => {
    expect(await geocodeCity('xyz', { fetchImpl: routedFetch({ geocoding: () => jsonResponse({ results: [] }) }) })).toBeNull();
    expect(await geocodeCity('xyz', { fetchImpl: routedFetch({ geocoding: () => jsonResponse({ generationtime_ms: 1 }) }) })).toBeNull();
  });

  it('propagates network failures as ApiError', async () => {
    const fetchImpl = routedFetch({
      geocoding: () => {
        throw new TypeError('Failed to fetch');
      },
    });
    await expect(geocodeCity('Munich', { fetchImpl })).rejects.toMatchObject({ kind: 'network' });
  });
});
