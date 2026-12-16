import { describe, it, expect, vi } from 'vitest';
import { placeName, reverseGeocode } from '../src/api/reverseGeocode.js';
import { NOMINATIM_REVERSE_URL, REVERSE_GEOCODE_TIMEOUT_MS } from '../src/config.js';
import { routedFetch, jsonResponse, hang } from './helpers/fakeFetch.js';

const answering = (body, status = 200) => routedFetch({ other: () => jsonResponse(body, status) });

describe('placeName', () => {
  it('picks city, town, village, hamlet, municipality, then name', () => {
    const order = ['city', 'town', 'village', 'hamlet', 'municipality'];
    for (let i = 0; i < order.length; i++) {
      const address = Object.fromEntries(order.slice(i).map((k) => [k, `n-${k}`]));
      expect(placeName({ address, name: 'fallback' })).toBe(`n-${order[i]}`);
    }
    expect(placeName({ address: {}, name: 'fallback' })).toBe('fallback');
  });

  it('skips blank fields and returns null when nothing usable is there', () => {
    expect(placeName({ address: { city: '  ', town: 'Bansko' } })).toBe('Bansko');
    for (const json of [{ error: 'Unable to geocode' }, {}, null, 'x', { address: { city: 5 }, name: ' ' }])
      expect(placeName(json)).toBeNull();
  });
});

describe('reverseGeocode', () => {
  it('sends one request with the documented query and no headers, and returns the name', async () => {
    const fetchImpl = answering({ address: { city: 'Munich' } });
    expect(await reverseGeocode(48.13718, 11.57549, { fetchImpl })).toBe('Munich');
    expect(fetchImpl.calls).toHaveLength(1);
    const { url, init } = fetchImpl.calls[0];
    const u = new URL(url);
    expect(`${u.origin}${u.pathname}`).toBe(NOMINATIM_REVERSE_URL);
    expect(Object.fromEntries(u.searchParams)).toEqual({
      format: 'jsonv2',
      lat: '48.13718',
      lon: '11.57549',
      zoom: '10',
      addressdetails: '1',
      'accept-language': 'en',
    });
    expect(init.headers).toBeUndefined();
  });

  it('returns null for an error body, HTTP 500, a network error and invalid JSON', async () => {
    expect(await reverseGeocode(1, 2, { fetchImpl: answering({ error: 'Unable to geocode' }) })).toBeNull();
    expect(await reverseGeocode(1, 2, { fetchImpl: answering({}, 500) })).toBeNull();
    expect(await reverseGeocode(1, 2, { fetchImpl: vi.fn().mockRejectedValue(new TypeError('offline')) })).toBeNull();
    expect(await reverseGeocode(1, 2, { fetchImpl: answering('not json') })).toBeNull();
  });

  it('returns null on timeout', async () => {
    vi.useFakeTimers();
    try {
      const fetchImpl = routedFetch({ other: (_url, init) => hang(init) });
      const result = reverseGeocode(1, 2, { fetchImpl, timeoutMs: 3000 });
      await vi.advanceTimersByTimeAsync(3000);
      expect(await result).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('does not fetch when offline or for non-finite coordinates', async () => {
    const fetchImpl = vi.fn();
    expect(await reverseGeocode(1, 2, { fetchImpl, isOnline: () => false })).toBeNull();
    expect(await reverseGeocode(Number.NaN, 2, { fetchImpl })).toBeNull();
    expect(await reverseGeocode(1, undefined, { fetchImpl })).toBeNull();
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('defaults to a 3 second timeout', () => {
    expect(REVERSE_GEOCODE_TIMEOUT_MS).toBe(3000);
  });
});
