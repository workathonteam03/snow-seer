import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  GEO_MESSAGES,
  GeoError,
  classifyGeoError,
  requestPosition,
  queryGeoPermission,
} from '../src/lib/geolocation.js';

const POS = { coords: { latitude: 48.1, longitude: 11.5 } };

describe('classifyGeoError', () => {
  it('maps codes and anything else to unavailable', () => {
    expect(classifyGeoError({ code: 1 })).toBe('denied');
    expect(classifyGeoError({ code: 2 })).toBe('unavailable');
    expect(classifyGeoError({ code: 3 })).toBe('timeout');
    expect(classifyGeoError(new GeoError('unsupported'))).toBe('unsupported');
    expect(classifyGeoError(new Error('x'))).toBe('unavailable');
    expect(classifyGeoError(undefined)).toBe('unavailable');
    expect(classifyGeoError('boom')).toBe('unavailable');
  });

  it('has a message for every class', () => {
    expect(GEO_MESSAGES.unavailable).toBe("Couldn't get a position, try again or type a city");
    expect(GEO_MESSAGES.timeout).toBe('Took too long, try again');
    expect(GEO_MESSAGES.denied).toContain('blocked');
    expect(GEO_MESSAGES.unsupported).toContain('Type a city');
  });
});

describe('requestPosition', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('resolves on success and clears the app timer', async () => {
    const geolocation = { getCurrentPosition: (ok) => ok(POS) };
    await expect(requestPosition({ geolocation, timeoutMs: 1000 })).resolves.toBe(POS);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('passes through a browser rejection', async () => {
    const geolocation = { getCurrentPosition: (_ok, fail) => fail({ code: 1 }) };
    await expect(requestPosition({ geolocation })).rejects.toEqual({ code: 1 });
  });

  it('the app timer rejects with code 3; a late callback is ignored', async () => {
    let later;
    const geolocation = { getCurrentPosition: (ok) => (later = ok) };
    const p = requestPosition({ geolocation, timeoutMs: 500 });
    const caught = p.catch((e) => e);
    vi.advanceTimersByTime(500);
    const err = await caught;
    expect(err).toBeInstanceOf(GeoError);
    expect(err.code).toBe(3);
    expect(classifyGeoError(err)).toBe('timeout');
    expect(() => later(POS)).not.toThrow();
    await expect(p).rejects.toBe(err);
  });

  it('without geolocation rejects with unsupported', async () => {
    const err = await requestPosition({ geolocation: undefined }).catch((e) => e);
    expect(err.code).toBe('unsupported');
  });
});

describe('queryGeoPermission', () => {
  const nav = (query) => ({ permissions: { query } });

  it('returns the state from the Permissions API', async () => {
    for (const state of ['granted', 'denied', 'prompt']) {
      expect(await queryGeoPermission(nav(async () => ({ state })))).toBe(state);
    }
  });

  it('returns unknown when the API is missing, throws, rejects or answers oddly', async () => {
    expect(await queryGeoPermission({})).toBe('unknown');
    expect(await queryGeoPermission(undefined)).toBe('unknown');
    expect(
      await queryGeoPermission(
        nav(() => {
          throw new TypeError('nope');
        }),
      ),
    ).toBe('unknown');
    expect(await queryGeoPermission(nav(() => Promise.reject(new Error('x'))))).toBe('unknown');
    expect(await queryGeoPermission(nav(async () => ({ state: 'maybe' })))).toBe('unknown');
    expect(await queryGeoPermission(nav(async () => null))).toBe('unknown');
  });

  it('calls onChange on a status change (addEventListener)', async () => {
    const status = new EventTarget();
    status.state = 'prompt';
    const onChange = vi.fn();
    expect(
      await queryGeoPermission(
        nav(async () => status),
        { onChange },
      ),
    ).toBe('prompt');
    status.state = 'denied';
    status.dispatchEvent(new Event('change'));
    expect(onChange).toHaveBeenCalledWith('denied');
  });

  it('calls onChange via onchange when there is no addEventListener', async () => {
    const status = { state: 'denied', onchange: null };
    const onChange = vi.fn();
    await queryGeoPermission(
      nav(async () => status),
      { onChange },
    );
    status.state = 'granted';
    status.onchange();
    expect(onChange).toHaveBeenCalledWith('granted');
  });
});
