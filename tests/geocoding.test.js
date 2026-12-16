import { describe, it, expect } from 'vitest';
import { geocodePlaces } from '../src/api/geocoding.js';
import { routedFetch, jsonResponse } from './helpers/fakeFetch.js';

const answering = (body) => routedFetch({ geocoding: () => jsonResponse(body) });

describe('geocodePlaces', () => {
  it('encodes the name, asks for 10 results and maps every one in order', async () => {
    const fetchImpl = answering({
      results: [
        {
          id: 2867714,
          name: 'Munich',
          admin1: 'Bavaria',
          admin2: 'Upper Bavaria',
          country: 'Germany',
          latitude: 48.1374,
          longitude: 11.5755,
        },
        {
          id: 5059071,
          name: 'Munich',
          admin1: 'North Dakota',
          country: 'United States',
          latitude: 48.67,
          longitude: -98.83,
        },
      ],
    });
    const res = await geocodePlaces('München', { fetchImpl });
    const url = new URL(fetchImpl.calls[0].url);
    expect(fetchImpl.calls[0].url).toContain('name=M%C3%BCnchen');
    expect(`${url.origin}${url.pathname}`).toBe('https://geocoding-api.open-meteo.com/v1/search');
    expect(url.searchParams.get('count')).toBe('10');
    expect(url.searchParams.get('language')).toBe('en');
    expect(url.searchParams.get('format')).toBe('json');
    expect(res).toEqual([
      {
        id: 2867714,
        name: 'Munich',
        label: 'Munich, Bavaria, Germany',
        admin1: 'Bavaria',
        admin2: 'Upper Bavaria',
        country: 'Germany',
        lat: 48.1374,
        lon: 11.5755,
      },
      {
        id: 5059071,
        name: 'Munich',
        label: 'Munich, North Dakota, United States',
        admin1: 'North Dakota',
        admin2: null,
        country: 'United States',
        lat: 48.67,
        lon: -98.83,
      },
    ]);
  });

  it('passes a custom count', async () => {
    const fetchImpl = answering({ results: [] });
    await geocodePlaces('Vail', { fetchImpl, count: 3 });
    expect(new URL(fetchImpl.calls[0].url).searchParams.get('count')).toBe('3');
  });

  it('filters empty label parts and maps them to null', async () => {
    const fetchImpl = answering({
      results: [{ name: 'Vaduz', admin1: '', country: 'Liechtenstein', latitude: 47.14, longitude: 9.52 }],
    });
    expect(await geocodePlaces('Vaduz', { fetchImpl })).toEqual([
      {
        id: null,
        name: 'Vaduz',
        label: 'Vaduz, Liechtenstein',
        admin1: null,
        admin2: null,
        country: 'Liechtenstein',
        lat: 47.14,
        lon: 9.52,
      },
    ]);
  });

  it('skips results without a name or finite coordinates', async () => {
    const fetchImpl = answering({
      results: [
        { name: 'A', latitude: null, longitude: 1 },
        { name: 'B', latitude: 1 },
        { latitude: 1, longitude: 2 },
        { name: 'C', latitude: 1, longitude: 2 },
      ],
    });
    expect((await geocodePlaces('x', { fetchImpl })).map((p) => p.name)).toEqual(['C']);
  });

  it('returns [] when results are empty or missing', async () => {
    expect(await geocodePlaces('xyz', { fetchImpl: answering({ results: [] }) })).toEqual([]);
    expect(await geocodePlaces('xyz', { fetchImpl: answering({ generationtime_ms: 1 }) })).toEqual([]);
  });

  it('propagates network failures as ApiError', async () => {
    const fetchImpl = routedFetch({
      geocoding: () => {
        throw new TypeError('Failed to fetch');
      },
    });
    await expect(geocodePlaces('Munich', { fetchImpl })).rejects.toMatchObject({ kind: 'network' });
  });
});
