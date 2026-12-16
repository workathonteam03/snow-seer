import { describe, it, expect } from 'vitest';
import { haversineKm } from '../src/lib/geo.js';

const INNSBRUCK = { lat: 47.2692, lon: 11.4041 };
const MUNICH = { lat: 48.1374, lon: 11.5755 };

describe('haversineKm', () => {
  it('is 0 for the same point', () => {
    expect(haversineKm(INNSBRUCK, INNSBRUCK)).toBe(0);
  });

  it('Innsbruck → Munich is about 98 km', () => {
    expect(Math.abs(haversineKm(INNSBRUCK, MUNICH) - 98)).toBeLessThanOrEqual(2);
  });

  it('is symmetric', () => {
    expect(haversineKm(INNSBRUCK, MUNICH)).toBeCloseTo(haversineKm(MUNICH, INNSBRUCK), 10);
  });

  it('throws TypeError on non-finite input', () => {
    expect(() => haversineKm({ lat: NaN, lon: 1 }, INNSBRUCK)).toThrow(TypeError);
    expect(() => haversineKm(INNSBRUCK, { lat: 1, lon: undefined })).toThrow(TypeError);
    expect(() => haversineKm(INNSBRUCK, { lat: '47', lon: 11 })).toThrow(TypeError);
  });
});
