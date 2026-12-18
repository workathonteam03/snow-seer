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
    expect(el.getAttribute('preserveAspectRatio')).toBe(variant === 'hero' ? 'xMidYMax slice' : 'xMidYMid slice');
    expect(el.querySelectorAll('path').length).toBeGreaterThanOrEqual(3);
  });

  it('the hero is the sunrise scene: 1440 x 900, a sun glow, palette fills only', () => {
    const el = mountainScene({ variant: 'hero' });
    expect(el.getAttribute('viewBox')).toBe('0 0 1440 900');
    expect(el.querySelectorAll('radialGradient').length).toBeGreaterThanOrEqual(1);
    expect(el.querySelector('use')).toBeNull();
    expect(el.querySelectorAll('path').length).toBeGreaterThan(30);
    const colours = [...el.querySelectorAll('[fill], [stop-color]')]
      .map((n) => n.getAttribute('fill') ?? n.getAttribute('stop-color'))
      .filter((c) => c.startsWith('#'));
    expect(colours.length).toBeGreaterThan(10);
    for (const colour of colours) expect(Object.values(PALETTE)).toContain(colour);
    expect(el.outerHTML).toContain(PALETTE['sky-top']);
    expect(el.outerHTML).toContain(PALETTE['dawn-peach']);
  });

  it('variants differ in viewBox', () => {
    const boxes = ['hero', 'banner', 'thumb'].map((variant) => mountainScene({ variant }).getAttribute('viewBox'));
    expect(new Set(boxes).size).toBe(3);
  });

  it.each(['hero', 'banner', 'thumb'])(
    '%s gradient ids are unique across two calls and referenced internally',
    (variant) => {
      const a = mountainScene({ variant, seed: 'x' });
      const b = mountainScene({ variant, seed: 'x' });
      const gradientIds = (svg) => [...svg.querySelectorAll('linearGradient, radialGradient')].map((g) => g.id);
      const idsA = gradientIds(a);
      const idsB = gradientIds(b);
      expect(idsA.length).toBeGreaterThan(0);
      expect(new Set(idsA).size).toBe(idsA.length);
      for (const id of idsA) expect(idsB).not.toContain(id);
      for (const svg of [a, b]) {
        const own = new Set(gradientIds(svg));
        const refs = [...svg.querySelectorAll('[fill^="url("]')].map(
          (el) => /^url\(#(.+)\)$/.exec(el.getAttribute('fill'))[1],
        );
        expect(refs.length).toBeGreaterThan(0);
        for (const ref of refs) expect(own.has(ref)).toBe(true);
      }
    },
  );

  it.each(['hero', 'banner', 'thumb'])('is deterministic for a seed apart from the id counter (%s)', (variant) => {
    const strip = (svg) => svg.outerHTML.replace(/ss-grad-\d+/g, 'ID');
    expect(strip(mountainScene({ variant, seed: 'abc' }))).toBe(strip(mountainScene({ variant, seed: 'abc' })));
    expect(strip(mountainScene({ variant, seed: 'abc' }))).not.toBe(
      strip(mountainScene({ variant, seed: 'other-resort' })),
    );
  });

  it('snowflakeMark is the brand mark: a night-700 tile, six arms and an accent dot', () => {
    const el = snowflakeMark({ className: 'h-8 w-8' });
    expect(el.namespaceURI).toBe(SVG_NS);
    expect(el.getAttribute('aria-hidden')).toBe('true');
    expect(el.getAttribute('focusable')).toBe('false');
    expect(el.getAttribute('class')).toBe('h-8 w-8');
    expect(el.getAttribute('viewBox')).toBe('0 0 40 40');
    const tile = el.querySelector('rect[rx="11"]');
    expect(tile.getAttribute('fill')).toBe(PALETTE['night-700']);
    const arms = el.querySelector('g');
    expect(arms.getAttribute('stroke')).toBe(PALETTE.snow);
    expect(arms.getAttribute('stroke-width')).toBe('2.4');
    expect([...arms.children].map((g) => g.getAttribute('transform'))).toEqual(
      [0, 60, 120, 180, 240, 300].map((deg) => `rotate(${deg} 20 20)`),
    );
    expect(el.querySelector('circle[r="2.6"]').getAttribute('fill')).toBe(PALETTE.accent);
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
  it('is an offline, decorative SVG in the night palette', () => {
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
    expect(svg.outerHTML).toContain(PALETTE['night-700']);
    expect(svg.outerHTML).toContain(PALETTE['glacier-100']);
  });
});
