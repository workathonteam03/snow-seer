// Original SVG illustrations: a gradient sky, three mountain layers with snow caps, pines and snow.
// Decorative only (aria-hidden). Small deterministic variation comes from a hash of `seed`.
import { svgEl } from './icons.js';
import { PALETTE } from './palette.js';

const VARIANTS = {
  hero: { w: 400, h: 520, peaks: [4, 3, 3], pines: 9, dots: 36, top: 0.42 },
  banner: { w: 640, h: 200, peaks: [5, 4, 3], pines: 12, dots: 18, top: 0.3 },
  thumb: { w: 96, h: 96, peaks: [2, 2, 1], pines: 0, dots: 0, top: 0.3 },
};

// Mountain layer tints; the seed picks one (the text never sits on these layers).
const RIDGE_SETS = [
  [PALETTE['ridge-far'], PALETTE['ridge-mid'], PALETTE['ridge-near']],
  ['#9db6d9', '#6a86b8', '#34518a'],
  ['#8eb5cf', '#58869f', '#2c5878'],
  ['#a2b1d8', '#7080b4', '#3a4a86'],
];

let counter = 0;

/** FNV-1a string hash → 32-bit unsigned int. */
function hash(str) {
  let h = 0x811c9dc5;
  for (const ch of String(str)) {
    h ^= ch.codePointAt(0);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

/** Small deterministic PRNG (mulberry32) in [0, 1). */
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const r1 = (n) => Math.round(n * 10) / 10;

/** Ridge points: valley, peak, valley, … across the width. */
function ridgePoints(rand, w, h, count, peakY, baseY) {
  const step = w / count;
  const pts = [[-step * 0.2, baseY - rand() * (baseY - peakY) * 0.3]];
  for (let i = 0; i < count; i++) {
    const px = step * (i + 0.5) + (rand() - 0.5) * step * 0.5;
    const py = peakY + rand() * (baseY - peakY) * 0.35;
    const vx = step * (i + 1) + (rand() - 0.5) * step * 0.2;
    const vy = baseY - rand() * (baseY - peakY) * 0.35;
    pts.push([px, py], [vx, vy]);
  }
  pts[pts.length - 1][0] = w + step * 0.2;
  return pts.map(([x, y]) => [r1(x), r1(y)]);
}

function layer(points, h, fill) {
  const d = `M${points.map(([x, y]) => `${x} ${y}`).join(' L')} L${points.at(-1)[0]} ${h} L${points[0][0]} ${h} Z`;
  return svgEl('path', { d, fill });
}

function snowCaps(points, fill) {
  const caps = [];
  for (let i = 1; i < points.length - 1; i += 2) {
    const [px, py] = points[i];
    const [lx, ly] = points[i - 1];
    const [rx, ry] = points[i + 1];
    const t = 0.3;
    const a = [px + (lx - px) * t, py + (ly - py) * t];
    const b = [px + (rx - px) * t, py + (ry - py) * t];
    const mid = [(a[0] + b[0]) / 2, Math.max(a[1], b[1]) - (Math.abs(b[1] - py) * t) / 3];
    const zig1 = [(a[0] + mid[0]) / 2, Math.max(a[1], mid[1]) + 3];
    const zig2 = [(mid[0] + b[0]) / 2, Math.max(b[1], mid[1]) + 3];
    const d = `M${r1(px)} ${r1(py)} L${r1(b[0])} ${r1(b[1])} L${r1(zig2[0])} ${r1(zig2[1])} L${r1(mid[0])} ${r1(mid[1])} L${r1(zig1[0])} ${r1(zig1[1])} L${r1(a[0])} ${r1(a[1])} Z`;
    caps.push(svgEl('path', { d, fill }));
  }
  return caps;
}

function pine(x, base, size, fill) {
  const tiers = [0, 0.32, 0.6].map((k, i) => {
    const top = base - size + size * k;
    const half = size * (0.22 + i * 0.07);
    return `M${r1(x)} ${r1(top)} L${r1(x + half)} ${r1(top + size * 0.42)} L${r1(x - half)} ${r1(top + size * 0.42)} Z`;
  });
  return svgEl('path', {
    d: `${tiers.join(' ')} M${r1(x - size * 0.04)} ${r1(base - size * 0.02)} h${r1(size * 0.08)} v${r1(size * 0.12)} h${r1(-size * 0.08)} Z`,
    fill,
  });
}

/** Mountain scene for the hero, the decision banner or a list thumb. */
export function mountainScene({ variant = 'banner', seed = '' } = {}) {
  const v = VARIANTS[variant] ?? VARIANTS.banner;
  const { w, h } = v;
  const rand = rng(hash(`${variant}:${seed}`));
  const ridges = RIDGE_SETS[hash(seed) % RIDGE_SETS.length];
  const id = `ss-grad-${++counter}`;

  const svg = svgEl('svg', {
    viewBox: `0 0 ${w} ${h}`,
    preserveAspectRatio: 'xMidYMid slice',
    'aria-hidden': 'true',
    focusable: 'false',
    class: 'h-full w-full',
  });

  const sky = svgEl(
    'linearGradient',
    { id, x1: 0, y1: 0, x2: 0, y2: 1 },
    svgEl('stop', { offset: '0', 'stop-color': PALETTE['navy-900'] }),
    svgEl('stop', { offset: String(v.top), 'stop-color': PALETTE['sky-top'] }),
    svgEl('stop', { offset: '0.75', 'stop-color': PALETTE['sky-mid'] }),
    svgEl('stop', { offset: '1', 'stop-color': PALETTE['sky-low'] }),
  );
  const nearId = `${id}-near`;
  const near = svgEl(
    'linearGradient',
    { id: nearId, x1: 0, y1: 0, x2: 0, y2: 1 },
    svgEl('stop', { offset: '0', 'stop-color': ridges[2] }),
    svgEl('stop', { offset: '1', 'stop-color': PALETTE['navy-800'] }),
  );
  svg.append(svgEl('defs', {}, sky, near), svgEl('rect', { x: 0, y: 0, width: w, height: h, fill: `url(#${id})` }));

  // Three layers from far to near. Snow caps can reach text laid over the scene, so that text
  // carries its own navy backing (decision banner, #current-location) instead of relying on the art.
  const bands = [
    [v.top + 0.05, 0.78],
    [v.top + 0.15, 0.86],
    [v.top + 0.28, 0.95],
  ];
  bands.forEach(([peak, base], i) => {
    const pts = ridgePoints(rand, w, h, v.peaks[i], h * peak, h * base);
    svg.append(layer(pts, h, i === 2 ? `url(#${nearId})` : ridges[i]), ...snowCaps(pts, PALETTE.snow));
  });

  // Snowy foreground.
  svg.append(
    svgEl('path', {
      d: `M0 ${r1(h * 0.93)} Q${r1(w * 0.3)} ${r1(h * 0.88)} ${r1(w * 0.55)} ${r1(h * 0.92)} T${w} ${r1(h * 0.9)} V${h} H0 Z`,
      fill: PALETTE.snow,
    }),
  );

  for (let i = 0; i < v.pines; i++) {
    const x = (w / v.pines) * (i + 0.5) + (rand() - 0.5) * (w / v.pines) * 0.6;
    const size = h * (0.1 + rand() * 0.08);
    svg.append(pine(x, h * (0.94 + rand() * 0.03), size, i % 3 === 0 ? PALETTE['pine-dark'] : PALETTE.pine));
  }

  for (let i = 0; i < v.dots; i++) {
    svg.append(
      svgEl('circle', {
        cx: r1(rand() * w),
        cy: r1(rand() * h * 0.85),
        r: r1(0.8 + rand() * 1.6),
        fill: PALETTE.white,
        'fill-opacity': r1(0.35 + rand() * 0.5),
      }),
    );
  }
  return svg;
}

/** Brand mark: a six-armed snowflake in a rounded tile. Decorative; the wordmark carries the name. */
export function snowflakeMark({ className = 'h-9 w-9' } = {}) {
  const svg = svgEl('svg', { viewBox: '0 0 40 40', 'aria-hidden': 'true', focusable: 'false', class: className });
  svg.append(svgEl('rect', { x: 0, y: 0, width: 40, height: 40, rx: 11, fill: PALETTE['navy-900'] }));
  const arms = svgEl('g', { stroke: PALETTE['ice-50'], 'stroke-width': 2.4, 'stroke-linecap': 'round', fill: 'none' });
  for (let i = 0; i < 6; i++) {
    const g = svgEl('g', { transform: `rotate(${i * 60} 20 20)` });
    g.append(svgEl('path', { d: 'M20 20 V8' }), svgEl('path', { d: 'M16.5 10.5 L20 13 L23.5 10.5' }));
    arms.append(g);
  }
  svg.append(arms, svgEl('circle', { cx: 20, cy: 20, r: 2.6, fill: '#7dd3fc' }));
  return svg;
}

// Skin tones are the only fills outside PALETTE.
const SKIN = '#e8b896';
const SKIN_SHADE = '#cf9a77';

/** Round placeholder portrait of a man in the navy/ice palette; decorative only (the wrapper carries the label). */
export function profileAvatar({ className = 'h-10 w-10' } = {}) {
  const svg = svgEl('svg', { viewBox: '0 0 40 40', 'aria-hidden': 'true', focusable: 'false', class: className });
  svg.append(
    svgEl('circle', { cx: 20, cy: 20, r: 20, fill: PALETTE['ice-200'] }),
    // Shoulders and collar.
    svgEl('path', { d: 'M4 40 C4 31 11 28 20 28 C29 28 36 31 36 40 Z', fill: PALETTE['navy-700'] }),
    svgEl('path', {
      d: 'M14.5 28.6 L20 34 L25.5 28.6 C23.6 28 21.9 27.8 20 27.8 C18.1 27.8 16.4 28 14.5 28.6 Z',
      fill: PALETTE['navy-800'],
    }),
    // Neck, ears, head.
    svgEl('rect', { x: 16.6, y: 23, width: 6.8, height: 6, rx: 2.5, fill: SKIN_SHADE }),
    svgEl('ellipse', { cx: 12.6, cy: 18, rx: 1.7, ry: 2.6, fill: SKIN_SHADE }),
    svgEl('ellipse', { cx: 27.4, cy: 18, rx: 1.7, ry: 2.6, fill: SKIN_SHADE }),
    svgEl('ellipse', { cx: 20, cy: 17.5, rx: 7.6, ry: 9, fill: SKIN }),
    // Short hair.
    svgEl('path', {
      d: 'M12.2 16.5 C11.6 9.6 15.6 7.4 20 7.4 C24.6 7.4 28.4 9.8 27.8 16.5 C26.6 14 24.4 12.4 20 12.4 C15.8 12.4 13.4 14 12.2 16.5 Z',
      fill: PALETTE['navy-900'],
    }),
    // Eyes, brows, smile.
    svgEl('circle', { cx: 16.8, cy: 18, r: 1, fill: PALETTE['navy-950'] }),
    svgEl('circle', { cx: 23.2, cy: 18, r: 1, fill: PALETTE['navy-950'] }),
    svgEl('path', {
      d: 'M14.8 15.4 L18.4 15.2 M21.6 15.2 L25.2 15.4',
      stroke: PALETTE['navy-950'],
      'stroke-width': 0.9,
      'stroke-linecap': 'round',
      fill: 'none',
    }),
    svgEl('path', {
      d: 'M17.4 22 Q20 24.2 22.6 22',
      stroke: PALETTE['navy-950'],
      'stroke-width': 0.9,
      'stroke-linecap': 'round',
      fill: 'none',
    }),
  );
  return svg;
}
