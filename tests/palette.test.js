import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PALETTE, contrastRatio } from '../src/ui/palette.js';

const css = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'style.css'), 'utf8');

describe('palette', () => {
  it('contrastRatio known values', () => {
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 5);
    expect(contrastRatio('#ffffff', '#ffffff')).toBeCloseTo(1, 5);
    expect(contrastRatio('#fff', '#000')).toBeCloseTo(21, 5);
  });

  it('CSS @theme tokens equal PALETTE', () => {
    const theme = /@theme\s*\{([\s\S]*?)\n\}/.exec(css)?.[1] ?? '';
    const tokens = [...theme.matchAll(/--color-((?:navy|ice)-\d+):\s*(#[0-9a-fA-F]{6})/g)];
    expect(tokens.length).toBe(7);
    for (const [, name, hex] of tokens) expect(hex.toLowerCase()).toBe(PALETTE[name]);
    for (const name of ['navy-950', 'navy-900', 'navy-800', 'navy-700', 'ice-50', 'ice-100', 'ice-200']) {
      expect(tokens.map((t) => t[1])).toContain(name);
    }
    expect(Object.isFrozen(PALETTE)).toBe(true);
  });

  it.each([
    ['white', 'navy-900'],
    ['white', 'navy-700'],
    ['navy-900', 'ice-50'],
    ['navy-900', 'white'],
    ['slate-600', 'white'],
    ['green-800', 'green-50'],
    ['green-800', 'green-100'],
    ['amber-800', 'amber-50'],
    ['amber-800', 'amber-100'],
    ['red-800', 'red-50'],
    ['red-800', 'red-100'],
    ['slate-700', 'slate-100'],
    ['amber-900', 'amber-50'],
  ])('text %s on %s reaches 4.5:1', (fg, bg) => {
    expect(contrastRatio(PALETTE[fg], PALETTE[bg])).toBeGreaterThanOrEqual(4.5);
  });

  it('status ring strokes reach 3:1 on white', () => {
    for (const status of ['GO', 'CAUTION', 'NO-GO', 'UNKNOWN']) {
      expect(contrastRatio(PALETTE.ring[status], PALETTE.white)).toBeGreaterThanOrEqual(3);
    }
  });

  it('style.css has a :focus-visible outline rule', () => {
    expect(css).toMatch(/:focus-visible\s*\{[^}]*outline:\s*3px solid/);
    expect(css).toMatch(/\.on-dark[^{]*:focus-visible\s*\{[^}]*outline-color:\s*(#fff|white)/);
  });

  it('white surfaces inside .on-dark reset the focus outline to sky-600', () => {
    // More specific than the .on-dark rule, so it wins inside the hero's white pill and panel.
    expect(css).toMatch(
      /\.on-dark\s+\.on-light\s+:where\([^)]*\):focus-visible[^{]*\{[^}]*outline-color:\s*var\(--color-sky-600\)/,
    );
    // A white control that is itself the light surface (the geocode preview button).
    expect(css).toMatch(
      /\.on-dark\s+:where\([^)]*\)\.on-light:focus-visible[^{]*\{[^}]*outline-color:\s*var\(--color-sky-600\)/,
    );
  });

  it('the location pill carries the focus ring and its input draws none (#33)', () => {
    const ring = /\.location-pill:focus-within\s*\{([^}]*)\}/.exec(css)?.[1] ?? '';
    expect(ring).toMatch(/outline:\s*3px solid var\(--color-sky-600\)/);
    expect(ring).toMatch(/outline-offset:\s*2px/);
    expect(css).toMatch(/\.location-pill\s+input:focus-visible\s*\{[^}]*outline:\s*none/);
  });

  it('style.css honours prefers-reduced-motion', () => {
    expect(css).toMatch(/prefers-reduced-motion:\s*reduce/);
  });
});
