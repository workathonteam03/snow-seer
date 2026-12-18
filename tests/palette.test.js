import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PALETTE, contrastRatio } from '../src/ui/palette.js';
import { classContrast, ruleBody, ruleColors, tokenHex } from './helpers/contrast.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const css = readFileSync(join(root, 'src', 'style.css'), 'utf8');
const ratio = (fg, bg) => contrastRatio(tokenHex(fg), tokenHex(bg));

/** The `--color-*` declarations of the single @theme block, name -> lower-case hex. */
function themeColors() {
  const theme = /@theme\s*\{([\s\S]*?)\n\}/.exec(css)?.[1] ?? '';
  return Object.fromEntries(
    [...theme.matchAll(/--color-([a-z0-9-]+):\s*(#[0-9a-fA-F]{6})/g)].map(([, name, hex]) => [name, hex.toLowerCase()]),
  );
}

const walk = (dir) =>
  readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry);
    return statSync(path).isDirectory() ? walk(path) : [path];
  });

describe('palette', () => {
  // T-PAL-1
  it('contrastRatio known values', () => {
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 5);
    expect(contrastRatio('#ffffff', '#ffffff')).toBeCloseTo(1, 5);
    expect(contrastRatio('#fff', '#000')).toBeCloseTo(21, 5);
  });

  // T-PAL-2
  it('the @theme --color-* tokens equal PALETTE one to one', () => {
    const tokens = themeColors();
    const names = Object.keys(PALETTE).filter((name) => name !== 'ring');
    expect(Object.keys(tokens).sort()).toEqual([...names].sort());
    for (const name of names) expect(tokens[name]).toBe(PALETTE[name]);
    expect(css).not.toMatch(/--color-(?:navy|ice)-/);
    expect((css.match(/@theme\s*\{/g) ?? []).length).toBe(1);
    expect(Object.isFrozen(PALETTE)).toBe(true);
    expect(Object.isFrozen(PALETTE.ring)).toBe(true);
    for (const name of names) expect(PALETTE[name]).toMatch(/^#[0-9a-f]{6}$/);
  });

  it('PALETTE.ring maps each status to the hex of its token and holds no retired keys', () => {
    expect(PALETTE.ring).toEqual({
      GO: PALETTE.go,
      CAUTION: PALETTE.maybe,
      'NO-GO': PALETTE.nogo,
      UNKNOWN: PALETTE['line-strong'],
    });
    for (const key of Object.keys(PALETTE))
      expect(key).not.toMatch(/^(?:navy|ice|slate|green|amber|red)-|^sky-low$|^pine-dark$/);
  });

  it('tokenHex throws on an unknown name', () => {
    expect(tokenHex('ink')).toBe(PALETTE.ink);
    expect(() => tokenHex('navy-900')).toThrow('Unknown colour token: navy-900');
    expect(() => tokenHex('ring')).toThrow('Unknown colour token: ring');
  });

  it('ruleBody and classContrast read CRLF css and never pass vacuously', () => {
    const sample = '.a,\r\n.b:hover {\r\n  color: var(--color-ink);\r\n  background: var(--color-white);\r\n}\r\n';
    expect(ruleBody(sample, '.b:hover')).toBe('color: var(--color-ink); background: var(--color-white);');
    expect(ruleBody(sample, '.c')).toBe('');
    expect(ruleColors(sample, '.a')).toEqual({ color: 'ink', background: 'white', border: null });
    expect(classContrast(sample, '.a')).toBeGreaterThan(15);
    expect(() => classContrast(sample, '.missing')).toThrow();
  });

  // T-PAL-3
  it('focus: the base rule, the field ring and the borderless input', () => {
    const base = /:where\([^)]*\):focus-visible\s*\{([^}]*)\}/.exec(css)?.[1] ?? '';
    expect(base).toMatch(/outline:\s*3px solid var\(--color-focus\)/);
    expect(base).toMatch(/outline-offset:\s*2px/);
    const ring = ruleBody(css, '.field:focus-within');
    expect(ring).toMatch(/outline: 3px solid var\(--color-focus\)/);
    expect(ring).toMatch(/outline-offset: 2px/);
    expect(ruleBody(css, '.field input:focus-visible')).toMatch(/outline: none/);
    expect(css).not.toMatch(/\.on-dark|\.on-light|\.location-pill/);
  });

  // T-PAL-4
  it('the reduced-motion block stops every animation, one rule each', () => {
    const block =
      /@media \(prefers-reduced-motion: reduce\) \{([\s\S]*?)\n\}/.exec(css.replace(/\r\n/g, '\n'))?.[1] ?? '';
    expect(block).toMatch(/html\s*\{\s*scroll-behavior:\s*auto;/);
    for (const selector of ['.spinner', '.powder-alarm', '.notice-pulse', '.snowfall']) {
      expect(block).toMatch(new RegExp(`${selector.replace('.', '\\.')}\\s*\\{\\s*animation:\\s*none;\\s*\\}`));
    }
    expect(block).toMatch(
      /\.btn:active:not\(:disabled\),[\s\S]*\.segmented button:active,[\s\S]*\.resort-row:hover\s*\{\s*transform:\s*none;/,
    );
  });

  // T-PAL-5
  describe('contrast', () => {
    const grounds = ['white', 'snow-50', 'glacier-100', 'sky-top', 'sky-mid', 'sky-horizon', 'dawn-peach', 'dawn-pink'];

    it.each(
      grounds.flatMap((bg) => [
        ['ink', bg, 4.5],
        ['ink-muted', bg, 4.5],
      ]),
    )('%s on %s reaches %s:1', (fg, bg, min) => {
      expect(ratio(fg, bg)).toBeGreaterThanOrEqual(min);
    });

    it.each(['go', 'maybe', 'nogo', 'unknown'])('.status--%s is ink on its tint, 6:1 or better', (mod) => {
      expect(classContrast(css, `.status--${mod}`)).toBeGreaterThanOrEqual(6);
      expect(ruleColors(css, `.status--${mod}`).background).not.toBeNull();
    });

    it('status graphics reach 3:1 on white and on glacier-100', () => {
      for (const token of ['go', 'maybe', 'nogo']) {
        expect(ratio(token, 'white')).toBeGreaterThanOrEqual(3);
        expect(ratio(token, 'glacier-100')).toBeGreaterThanOrEqual(3);
      }
      for (const status of ['GO', 'CAUTION', 'NO-GO', 'UNKNOWN']) {
        expect(contrastRatio(PALETTE.ring[status], PALETTE.white)).toBeGreaterThanOrEqual(3);
      }
    });

    it.each([
      ['.powder-alarm', 13],
      ['.golden', 9.5],
      ['.golden-line', 15],
      ['.alert--warning', 6],
      ['.alert--danger', 6],
      ['.alert--warning .alert__level', 6],
      ['.alert--danger .alert__level', 6],
      ['.notice--warning', 6],
      ['.notice--info', 6],
      ['.notice--success', 6],
      ['.notice--error', 6],
      ['.summary--go', 6],
      ['.summary--maybe', 6],
      ['.summary--nogo', 6],
      ['.summary--unknown', 6],
      ['.chip', 4.5],
      ['.btn--primary', 15],
      ['.btn--dark', 15],
      ['.btn--ghost', 15],
      ['.btn--danger', 6],
      ['.segmented button[aria-pressed="true"]', 15],
      ['.stepbar [aria-current="step"]', 12],
      ['.resort-row__rank', 15],
      ['.chart-tip', 15],
      ['.chart-hint', 15],
      ['.site-header', 11],
      ['.site-footer', 11],
      ['.tile', 15],
      ['.toast', 15],
    ])('%s text reaches %s:1', (selector, min) => {
      expect(classContrast(css, selector)).toBeGreaterThanOrEqual(min);
    });

    it.each([
      ['.hint', 'white'],
      ['.label', 'white'],
      ['.muted', 'white'],
      ['.tile__label', 'glacier-100'],
      ['.resort-row__orig', 'white'],
      ['.resort-row__dist', 'white'],
      ['.resort-row__golden', 'white'],
      ['.resort-head-row', 'snow-50'],
      ['.compare-table th[scope="col"]', 'white'],
      ['.hero-lead', 'sky-mid'],
    ])('%s on %s reaches 4.5:1', (selector, over) => {
      expect(classContrast(css, selector, { over })).toBeGreaterThanOrEqual(4.5);
    });

    it('the gold border holds on white and the focus ring on light grounds', () => {
      expect(ratio('gold-line', 'white')).toBeGreaterThanOrEqual(3);
      for (const bg of ['white', 'glacier-100', 'sky-top']) expect(ratio('focus', bg)).toBeGreaterThanOrEqual(3);
    });

    it('the site header muted text and the .link hold on the hero sky and the footer stops', () => {
      expect(ratio('ink-muted', 'sky-top')).toBeGreaterThanOrEqual(5);
      for (const bg of ['white', 'frost-100', 'sky-horizon']) {
        expect(classContrast(css, '.link', { over: bg })).toBeGreaterThanOrEqual(5.2);
      }
      for (const bg of ['white', 'glacier-100']) {
        expect(classContrast(css, '.icon-link', { over: bg })).toBeGreaterThanOrEqual(5.2);
      }
    });
  });

  // T-PAL-6
  it('no retired or default-hue colour utility and no on-dark / on-light in src or index.html', () => {
    const files = [...walk(join(root, 'src')).filter((f) => f.endsWith('.js')), join(root, 'index.html')];
    // Any utility (also `border-t-…`, `ring-offset-…`, `shadow-…`, `caret-…`, `!` forms) that ends in a default hue and a
    // shade number, or in plain white / black. The design's own `sky-top` / `sky-mid` have no shade number, so they pass.
    const hues =
      'navy|ice|slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose';
    const retired = new RegExp(
      `(?:^|[\\s"'\`:!\\[])!?[a-z][a-z0-9-]*-(?:(?:${hues})-(?:50|[1-9]00|950)|white|black)(?![\\w-])`,
    );
    const arbitrary =
      /(?:^|[\s"'`:!])!?(?:bg|text|border|ring|fill|stroke|from|via|to|shadow|outline|decoration|accent|caret|divide)-\[(?:#|rgb|hsl|oklch)/;
    const retiredClass = /\bon-(?:dark|light)\b/;
    const flagged = (cls) => [retired, arbitrary].some((pattern) => pattern.test(` ${cls} `));
    for (const cls of [
      'bg-white!',
      '!text-white',
      'border-t-slate-200',
      'shadow-black/20',
      'ring-offset-white',
      'caret-red-500',
      'text-blue-600',
      'md:bg-orange-50',
      'bg-[#fff]',
    ]) {
      expect(flagged(cls), `${cls} is a retired colour utility`).toBe(true);
    }
    for (const cls of [
      'bg-sky-top',
      'from-sky-top',
      'to-sky-horizon',
      'text-ink-muted',
      'ring-line',
      'bg-glacier-100',
    ]) {
      expect(flagged(cls), `${cls} is a design token`).toBe(false);
    }
    for (const file of files) {
      const text = readFileSync(file, 'utf8');
      const rel = relative(root, file);
      for (const pattern of [retired, arbitrary, retiredClass]) {
        const match = pattern.exec(text);
        expect(match, `${rel}: retired colour class "${match?.[0].trim()}"`).toBeNull();
      }
    }
  });

  // T-PAL-7
  it('style.css has @layer components and every shared class as a selector inside it', () => {
    expect(css).toMatch(/@layer components\s*\{/);
    const plain = css.replace(/\/\*[\s\S]*?\*\//g, '');
    const selectors = (text) => [...text.matchAll(/([^{};]+)\{/g)].map((m) => m[1]).join('\n');
    // The text of the `@layer components { … }` block: a rule moved out of it would beat `hidden`, `p-0`, `whitespace-normal`.
    const start = plain.search(/@layer components\s*\{/);
    let depth = 0;
    let end = -1;
    for (let i = plain.indexOf('{', start); i < plain.length && end < 0; i++) {
      if (plain[i] === '{') depth++;
      else if (plain[i] === '}' && --depth === 0) end = i;
    }
    expect(end, '@layer components is closed').toBeGreaterThan(start);
    const layerSelectors = selectors(plain.slice(start, end + 1));
    // Declared after the layer on purpose: the markdown prose and the motion helpers have no utility to lose to.
    const unlayered = ['spinner', 'notice-pulse', 'prose-lite'];
    const classes = [
      't-display',
      't-xl',
      't-lg',
      't-sm',
      't-xs',
      'caps',
      'num',
      'muted',
      'icon',
      'icon--sm',
      'icon--lg',
      'card',
      'card-title',
      'row-card',
      'tile',
      'tile__value',
      'tile__label',
      'decision-card',
      'decision-verdict',
      'decision-stats',
      'link',
      'btn',
      'btn--primary',
      'btn--lg',
      'btn--dark',
      'btn--ghost',
      'btn--danger',
      'btn-icon',
      'chip',
      'status',
      'status--go',
      'status--maybe',
      'status--nogo',
      'status--unknown',
      'powder-alarm',
      'golden',
      'golden-line',
      'score-ring',
      'score-ring__track',
      'score-ring__arc',
      'score-ring__value',
      'score-ring__unit',
      'verdict',
      'verdict--go',
      'verdict--maybe',
      'verdict--nogo',
      'verdict--unknown',
      'score-ring--lg',
      'is-go',
      'is-maybe',
      'is-nogo',
      'label',
      'field',
      'field--select',
      'hint',
      'segmented',
      'check',
      'stepbar',
      'alert',
      'alert--warning',
      'alert--danger',
      'alert__body',
      'alert__title',
      'alert__text',
      'alert__level',
      'notice',
      'notice--warning',
      'notice--info',
      'notice--success',
      'notice--error',
      'toast',
      'toast--warning',
      'toast--info',
      'toast--success',
      'toast--error',
      'summary',
      'summary--go',
      'summary--maybe',
      'summary--nogo',
      'summary--unknown',
      'site-header',
      'site-hero',
      'search-card',
      'hero-title',
      'hero-lead',
      'snowfall',
      'resort-list-block',
      'resort-list',
      'resort-row',
      'resort-row__rank',
      'resort-row__name',
      'resort-row__line',
      'resort-row__title',
      'resort-row__orig',
      'resort-row__dist',
      'resort-row__golden',
      'resort-row__status',
      'resort-row__score',
      'resort-row__stats',
      'resort-row__stat',
      'resort-row__compare',
      'resort-head-row',
      'compare-card',
      'compare-table',
      'icon-link',
      'place-option',
      'resort-profile',
      'hint-card',
      'week',
      'week-day',
      'week-day--golden',
      'week-day__ribbon',
      'chart-panel',
      'chart-hint',
      'chart-tip',
      'dialog-scrim',
      'site-footer',
      'avatar',
      'spinner',
      'notice-pulse',
      'prose-lite',
    ];
    for (const name of classes) {
      const where = unlayered.includes(name) ? selectors(plain) : layerSelectors;
      expect(where, `.${name}`).toMatch(new RegExp(`\\.${name}(?![\\w-])`));
    }
    expect(css).toMatch(/@keyframes snowfall\b/);
    expect(css).toMatch(/@keyframes snowseer-notice-pulse\b/);
  });

  it('declares the non-colour design tokens in a plain :root block', () => {
    const root = ruleBody(css, ':root');
    for (const token of [
      '--tap: 44px',
      '--field-h: 52px',
      '--snowfall-dur: 14s',
      '--r-pill',
      '--shadow-2',
      '--fs-display',
      '--dur-fast',
      '--ease-out',
    ]) {
      expect(root).toContain(token);
    }
  });

  // T-PAL-8
  it('the verdict word reaches 7:1 in its status ink over the white card', () => {
    for (const mod of ['go', 'maybe', 'nogo']) {
      const { color } = ruleColors(css, `.verdict--${mod}`);
      expect(color, `.verdict--${mod}`).toBe(`${mod}-ink`);
      expect(classContrast(css, `.verdict--${mod}`, { over: 'white' }), mod).toBeGreaterThanOrEqual(7);
    }
    expect(classContrast(css, '.verdict--unknown', { over: 'white' })).toBeGreaterThanOrEqual(4.5);
    expect(classContrast(css, '.score-ring__unit', { over: 'white' })).toBeGreaterThanOrEqual(4.5);
  });
});
