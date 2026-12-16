import { describe, it, expect } from 'vitest';
import { MOCK_RESORTS } from '../src/data/mockResorts.js';

describe('MOCK_RESORTS', () => {
  it('holds exactly 5 resorts with unique ids', () => {
    expect(MOCK_RESORTS).toHaveLength(5);
    expect(new Set(MOCK_RESORTS.map((r) => r.id)).size).toBe(5);
  });

  it('every resort has a name, valid coordinates and the mock source', () => {
    for (const r of MOCK_RESORTS) {
      expect(r.id.startsWith('mock-')).toBe(true);
      expect(r.name.trim().length).toBeGreaterThan(0);
      expect(Number.isFinite(r.lat)).toBe(true);
      expect(Number.isFinite(r.lon)).toBe(true);
      expect(r.lat).toBeGreaterThanOrEqual(-90);
      expect(r.lat).toBeLessThanOrEqual(90);
      expect(r.lon).toBeGreaterThanOrEqual(-180);
      expect(r.lon).toBeLessThanOrEqual(180);
      expect(r.source).toBe('mock');
    }
  });
});
