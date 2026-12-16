import { describe, it, expect, vi } from 'vitest';
import { createProfileLoader } from '../src/services/profiles.js';

const DATA = { abc: { minElevationM: 100, maxElevationM: 200 }, def: { lifts: { gondola: 1 } } };

describe('createProfileLoader', () => {
  it('imports once for several gets and reads the default export', async () => {
    const importFn = vi.fn(async () => ({ default: DATA }));
    const loader = createProfileLoader(importFn);
    const [a, d] = await Promise.all([loader.get('abc'), loader.get('def')]);
    expect(a).toEqual(DATA.abc);
    expect(d).toEqual(DATA.def);
    expect(await loader.get('abc')).toEqual(DATA.abc);
    expect(importFn).toHaveBeenCalledTimes(1);
  });

  it('does not cache a rejected import; the next get retries', async () => {
    const importFn = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue({ default: DATA });
    const loader = createProfileLoader(importFn);
    await expect(loader.get('abc')).rejects.toThrow('offline');
    expect(await loader.get('abc')).toEqual(DATA.abc);
    expect(importFn).toHaveBeenCalledTimes(2);
  });

  it('returns null for osm- ids without importing', async () => {
    const importFn = vi.fn(async () => ({ default: DATA }));
    const loader = createProfileLoader(importFn);
    expect(await loader.get('osm-way-42')).toBeNull();
    expect(importFn).not.toHaveBeenCalled();
  });

  it('returns null for unknown ids', async () => {
    const loader = createProfileLoader(async () => ({ default: DATA }));
    expect(await loader.get('nope')).toBeNull();
    expect(await loader.get('toString')).toBeNull();
  });
});
