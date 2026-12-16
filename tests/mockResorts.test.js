import { describe, it, expect } from 'vitest';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MOCK_RESORTS } from './fixtures/mockResorts.js';

const SRC = join(dirname(fileURLToPath(import.meta.url)), '..', 'src');

/** Every source file under src/ (the bundled JSON dataset excluded). */
const sourceFiles = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? sourceFiles(join(dir, e.name)) : /\.(js|mjs|css|html)$/.test(e.name) ? [join(dir, e.name)] : [],
  );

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

describe('no sample fallback at runtime', () => {
  it('the app ships no sample fallback', () => {
    expect(existsSync(join(SRC, 'data', 'mockResorts.js'))).toBe(false);
    const files = sourceFiles(SRC);
    expect(files.length).toBeGreaterThan(10);
    const offenders = files.filter((f) => /mockResorts|MOCK_RESORT|'sample'/.test(readFileSync(f, 'utf8')));
    expect(offenders).toEqual([]);
  });
});
