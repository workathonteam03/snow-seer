import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as config from '../src/config.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

function jsFiles(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name);
    if (e.isDirectory()) return jsFiles(p);
    return e.name.endsWith('.js') ? [p] : [];
  });
}

describe('config smoke', () => {
  it('RESORT_LIMIT is within the clarified 10..15 range', () => {
    expect(config.RESORT_LIMIT).toBeGreaterThanOrEqual(10);
    expect(config.RESORT_LIMIT).toBeLessThanOrEqual(15);
  });

  it('has no default location', () => {
    expect('DEFAULT_LOCATION' in config).toBe(false);
  });

  it('notice limits', () => {
    expect(config.NOTICE_MAX).toBe(3);
    expect(config.NOTICE_TIMEOUT_MS).toEqual({ info: 4000, success: 4000, warning: 7000 });
  });

  it('no default location remains in src or index.html', () => {
    const files = [...jsFiles(join(root, 'src')), join(root, 'index.html')];
    expect(files.length).toBeGreaterThan(10);
    for (const file of files) {
      const text = readFileSync(file, 'utf8');
      expect(text, file).not.toContain('DEFAULT_LOCATION');
      expect(text, file).not.toMatch(/Innsbruck/);
    }
  });
});
