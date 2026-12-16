// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { icon, ICON_NAMES } from '../src/ui/icons.js';
import { PALETTE } from '../src/ui/palette.js';
import { mountainScene, profileAvatar, snowflakeMark } from '../src/ui/illustrations.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');

describe('icon', () => {
  it('returns an SVG-namespace element with aria-hidden', () => {
    const el = icon('pin');
    expect(el.namespaceURI).toBe(SVG_NS);
    expect(el.tagName.toLowerCase()).toBe('svg');
    expect(el.getAttribute('aria-hidden')).toBe('true');
    expect(el.getAttribute('focusable')).toBe('false');
    expect(el.getAttribute('viewBox')).toBe('0 0 24 24');
    expect(el.getAttribute('stroke')).toBe('currentColor');
    expect(el.getAttribute('fill')).toBe('none');
    expect(el.getAttribute('class')).toBe('h-5 w-5');
    expect([...el.children].every((c) => c.namespaceURI === SVG_NS)).toBe(true);
  });

  it('the title variant has role=img and a <title>', () => {
    const el = icon('star', { title: 'Best day', className: 'h-4 w-4' });
    expect(el.getAttribute('role')).toBe('img');
    expect(el.hasAttribute('aria-hidden')).toBe(false);
    expect(el.querySelector('title').textContent).toBe('Best day');
    expect(el.getAttribute('class')).toBe('h-4 w-4');
  });

  it('an unknown name throws', () => {
    expect(() => icon('nope')).toThrow('Unknown icon: nope');
  });

  it('every ICON_NAMES entry renders', () => {
    expect(Object.isFrozen(ICON_NAMES)).toBe(true);
    expect(ICON_NAMES).toHaveLength(24);
    for (const name of ICON_NAMES) {
      const el = icon(name);
      expect(el.children.length).toBeGreaterThan(0);
    }
  });
});

describe('illustrations', () => {
  it.each(['hero', 'banner', 'thumb'])('mountainScene %s renders a decorative SVG', (variant) => {
    const el = mountainScene({ variant, seed: 'osm-1' });
    expect(el.namespaceURI).toBe(SVG_NS);
    expect(el.getAttribute('aria-hidden')).toBe('true');
    expect(el.getAttribute('focusable')).toBe('false');
    expect(el.getAttribute('preserveAspectRatio')).toBe('xMidYMid slice');
    expect(el.querySelectorAll('path').length).toBeGreaterThanOrEqual(3);
  });

  it('variants differ in viewBox', () => {
    const boxes = ['hero', 'banner', 'thumb'].map((variant) => mountainScene({ variant }).getAttribute('viewBox'));
    expect(new Set(boxes).size).toBe(3);
  });

  it('gradient ids are unique across two calls and referenced internally', () => {
    const a = mountainScene({ variant: 'banner', seed: 'x' });
    const b = mountainScene({ variant: 'banner', seed: 'x' });
    const idsA = [...a.querySelectorAll('linearGradient')].map((g) => g.id);
    const idsB = [...b.querySelectorAll('linearGradient')].map((g) => g.id);
    expect(idsA.length).toBeGreaterThan(0);
    for (const id of idsA) expect(idsB).not.toContain(id);
    for (const svg of [a, b]) {
      const own = new Set([...svg.querySelectorAll('linearGradient')].map((g) => g.id));
      const refs = [...svg.querySelectorAll('[fill^="url("]')].map(
        (el) => /^url\(#(.+)\)$/.exec(el.getAttribute('fill'))[1],
      );
      expect(refs.length).toBeGreaterThan(0);
      for (const ref of refs) expect(own.has(ref)).toBe(true);
    }
  });

  it('is deterministic for a seed apart from the id counter', () => {
    const strip = (svg) => svg.outerHTML.replace(/ss-grad-\d+/g, 'ID');
    expect(strip(mountainScene({ variant: 'thumb', seed: 'abc' }))).toBe(
      strip(mountainScene({ variant: 'thumb', seed: 'abc' })),
    );
    expect(strip(mountainScene({ variant: 'thumb', seed: 'abc' }))).not.toBe(
      strip(mountainScene({ variant: 'thumb', seed: 'other-resort' })),
    );
  });

  it('snowflakeMark is decorative', () => {
    const el = snowflakeMark({ className: 'h-8 w-8' });
    expect(el.namespaceURI).toBe(SVG_NS);
    expect(el.getAttribute('aria-hidden')).toBe('true');
    expect(el.getAttribute('class')).toBe('h-8 w-8');
  });
});

describe('sources', () => {
  it('no emoji in ui sources', () => {
    const files = [
      'index.html',
      ...readdirSync(join(root, 'src', 'ui'))
        .filter((f) => f.endsWith('.js'))
        .map((f) => join('src', 'ui', f)),
    ];
    for (const file of files) {
      const text = readFileSync(join(root, file), 'utf8');
      const hit = /\p{Extended_Pictographic}/u.exec(text);
      expect(hit ? `${file}: ${hit[0]}` : null).toBeNull();
    }
  });
});

describe('powder alarm animation', () => {
  const css = readFileSync(join(root, 'src', 'style.css'), 'utf8');

  it('has a glow keyframe animation and a static glow', () => {
    expect(css).toMatch(/@keyframes snowseer-powder-glow/);
    const rule = /\.powder-alarm\s*\{([^}]*)\}/.exec(css)[1];
    expect(rule).toContain('box-shadow');
    expect(rule).toMatch(/animation:\s*snowseer-powder-glow/);
  });

  it('turns the animation off for prefers-reduced-motion', () => {
    const start = css.indexOf('@media (prefers-reduced-motion: reduce)');
    expect(start).toBeGreaterThan(-1);
    // Cut the media block at its matching closing brace.
    let depth = 0;
    let end = start;
    for (let i = css.indexOf('{', start); i < css.length; i++) {
      if (css[i] === '{') depth++;
      if (css[i] === '}' && --depth === 0) {
        end = i;
        break;
      }
    }
    const block = css.slice(start, end);
    expect(block).toMatch(/\.powder-alarm\s*\{\s*animation:\s*none;?\s*\}/);
  });
});

describe('profileAvatar', () => {
  it('is an offline, decorative SVG in the navy palette', () => {
    const svg = profileAvatar({ className: 'h-12 w-12' });
    expect(svg.namespaceURI).toBe(SVG_NS);
    expect(svg.getAttribute('aria-hidden')).toBe('true');
    expect(svg.getAttribute('focusable')).toBe('false');
    expect(svg.getAttribute('viewBox')).toBe('0 0 40 40');
    expect(svg.getAttribute('class')).toBe('h-12 w-12');
    expect(svg.children.length).toBeGreaterThanOrEqual(5);
    for (const child of svg.querySelectorAll('*')) expect(child.namespaceURI).toBe(SVG_NS);
    expect(svg.querySelector('title, desc, image, use')).toBeNull();
    expect(svg.outerHTML).not.toMatch(/href|https?:/);
    expect(svg.outerHTML).toContain(PALETTE['navy-700']);
  });
});
