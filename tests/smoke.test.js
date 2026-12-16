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

  it('FORECAST_MAX_AGE_MS is one hour', () => {
    expect(config.FORECAST_MAX_AGE_MS).toBe(3_600_000);
  });

  it('has no default location', () => {
    expect('DEFAULT_LOCATION' in config).toBe(false);
  });

  it('notice limits', () => {
    expect(config.NOTICE_MAX).toBe(3);
    expect(config.NOTICE_TIMEOUT_MS).toEqual({ info: 4000, success: 4000, warning: 7000 });
  });

  it('COMPANY holds the known company data and leaves every registration value unset (never invented)', () => {
    expect(Object.isFrozen(config.COMPANY)).toBe(true);
    expect(config.COMPANY).toMatchObject({
      name: 'The Snowflow Orchestrators',
      city: 'Sofia',
      country: 'Bulgaria',
      email: 'info@thesnowfloworchestrators.eu',
    });
    for (const key of ['legalForm', 'uic', 'vatNumber', 'registeredAddress', 'managingDirector']) {
      expect(config.COMPANY[key], key).toBeNull();
    }
  });

  it('ATTRIBUTION_URLS and SAFETY_DISCLAIMER', () => {
    expect(Object.isFrozen(config.ATTRIBUTION_URLS)).toBe(true);
    expect(config.ATTRIBUTION_URLS).toEqual({
      openMeteo: 'https://open-meteo.com/',
      ccBy40: 'https://creativecommons.org/licenses/by/4.0/',
      osmCopyright: 'https://www.openstreetmap.org/copyright',
      openSkiMap: 'https://openskimap.org',
    });
    expect(config.SAFETY_DISCLAIMER).toBe(
      'Forecasts can be wrong. Always check the local avalanche bulletin and resort information before you go.',
    );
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
