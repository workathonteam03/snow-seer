import { describe, it, expect } from 'vitest';
import { RESORT_LIMIT, DEFAULT_LOCATION } from '../src/config.js';

describe('config smoke', () => {
  it('RESORT_LIMIT is within the clarified 10..15 range', () => {
    expect(RESORT_LIMIT).toBeGreaterThanOrEqual(10);
    expect(RESORT_LIMIT).toBeLessThanOrEqual(15);
  });

  it('DEFAULT_LOCATION has finite coordinates and a label', () => {
    expect(Number.isFinite(DEFAULT_LOCATION.lat)).toBe(true);
    expect(Number.isFinite(DEFAULT_LOCATION.lon)).toBe(true);
    expect(typeof DEFAULT_LOCATION.label).toBe('string');
    expect(DEFAULT_LOCATION.label.length).toBeGreaterThan(0);
  });
});
