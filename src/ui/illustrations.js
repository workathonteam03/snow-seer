// Original SVG illustrations in the bluebird-day palette: a sunrise sky, three mountain layers with snow
// caps, pines and snow. Decorative only (aria-hidden). Small deterministic variation comes from a hash of `seed`.
// SVG fills need literal colours, so every colour here is a hex from PALETTE.
import { svgEl } from './icons.js';
import { PALETTE } from './palette.js';

// The banner and the list thumb are generated; the hero is the fixed sunrise scene (see heroScene).
const VARIANTS = {
  banner: { w: 640, h: 200, peaks: [5, 4, 3], pines: 12, dots: 18, top: 0.3 },
  thumb: { w: 96, h: 96, peaks: [2, 2, 1], pines: 0, dots: 0, top: 0.3 },
};

// Mountain layer tints, far to near; the seed picks one (text sits on its own plate, not on these layers).
const RIDGE_SETS = [
  [PALETTE['ridge-far'], PALETTE['ridge-mid'], PALETTE['ridge-near']],
  [PALETTE['ridge-far'], PALETTE['ridge-near'], PALETTE['ridge-shade']],
  [PALETTE['ridge-far'], PALETTE['ridge-mid'], PALETTE['ridge-shade']],
  [PALETTE['ridge-mid'], PALETTE['ridge-near'], PALETTE['ridge-shade']],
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

// One pine, 100 tall with its foot on y 0, as polygon points.
const PINE_SHAPE = [
  [0, -100],
  [12, -68],
  [6, -68],
  [17, -42],
  [8, -42],
  [22, -12],
  [3, -12],
  [3, 0],
  [-3, 0],
  [-3, -12],
  [-22, -12],
  [-8, -42],
  [-17, -42],
  [-6, -68],
  [-12, -68],
];

// The hero's pines: foot x, foot y, size (1 = 100 tall), left to right across the 1440-wide scene.
const HERO_PINES = [
  [30, 882, 1],
  [72, 884, 0.74],
  [112, 880, 1.12],
  [160, 884, 0.82],
  [204, 880, 0.62],
  [252, 884, 0.96],
  [300, 882, 0.7],
  [470, 884, 0.6],
  [512, 880, 0.86],
  [556, 884, 0.68],
  [640, 882, 0.72],
  [684, 884, 0.94],
  [728, 880, 0.66],
  [900, 884, 0.8],
  [944, 880, 1.04],
  [990, 884, 0.7],
  [1090, 882, 0.88],
  [1134, 880, 1.12],
  [1180, 884, 0.72],
  [1226, 882, 0.94],
  [1300, 880, 0.66],
  [1344, 884, 1],
  [1392, 880, 0.78],
  [1428, 884, 1.08],
];

/** A pine as its own path (no <use>, so ids stay simple); `size` scales the 100-tall shape. */
function pineAt(x, y, size, fill) {
  const d = PINE_SHAPE.map(([px, py], i) => `${i ? 'L' : 'M'}${r1(x + px * size)} ${r1(y + py * size)}`).join(' ');
  return svgEl('path', { d: `${d} Z`, fill });
}

const stop = (offset, color, opacity) =>
  svgEl('stop', { offset, 'stop-color': color, ...(opacity === undefined ? {} : { 'stop-opacity': opacity }) });

/** The hero: a bluebird sunrise behind sunlit peaks (the design's hero-scene), 1440 x 900, anchored at the bottom. */
function heroScene(seed) {
  const rand = rng(hash(`hero:${seed}`));
  const id = `ss-grad-${++counter}`;
  const svg = svgEl('svg', {
    viewBox: '0 0 1440 900',
    preserveAspectRatio: 'xMidYMax slice',
    'aria-hidden': 'true',
    focusable: 'false',
    class: 'h-full w-full',
  });

  // Clear sky to dawn cream, a flat peach-to-pink warmth low on the right, and a soft sun halo.
  const defs = svgEl(
    'defs',
    {},
    svgEl(
      'linearGradient',
      { id, x1: 0, y1: 0, x2: 0, y2: 900, gradientUnits: 'userSpaceOnUse' },
      stop('0', PALETTE['sky-top']),
      stop('0.5', PALETTE['sky-mid']),
      stop('1', PALETTE['sky-horizon']),
    ),
    svgEl(
      'radialGradient',
      {
        id: `${id}-glow`,
        cx: 0,
        cy: 0,
        r: 1,
        gradientUnits: 'userSpaceOnUse',
        gradientTransform: 'translate(1190 575) scale(480 55)',
      },
      stop('0', PALETTE['dawn-peach'], 1),
      stop('0.45', PALETTE['dawn-peach'], 0.75),
      stop('0.75', PALETTE['dawn-pink'], 0.45),
      stop('1', PALETTE['dawn-pink'], 0),
    ),
    svgEl(
      'radialGradient',
      { id: `${id}-halo`, cx: 0.5, cy: 0.5, r: 0.5 },
      stop('0', PALETTE.sun, 0.55),
      stop('0.12', PALETTE.sun, 0.5),
      stop('0.35', PALETTE.sun, 0.24),
      stop('0.65', PALETTE.sun, 0.08),
      stop('1', PALETTE.sun, 0),
    ),
  );
  svg.append(
    defs,
    svgEl('rect', { x: 0, y: 0, width: 1440, height: 900, fill: `url(#${id})` }),
    svgEl('circle', { cx: 1300, cy: 150, r: 360, fill: `url(#${id}-halo)` }),
    svgEl('circle', { cx: 1300, cy: 150, r: 44, fill: PALETTE.sun }),
    svgEl('rect', { x: 0, y: 520, width: 1440, height: 380, fill: `url(#${id}-glow)` }),
  );

  const path = (d, fill) => svgEl('path', { d, fill });
  // Far ridge, then the mid ridge with its snow caps.
  svg.append(
    path(
      'M0 706 L90 676 L170 698 L260 656 L350 686 L450 646 L550 678 L650 640 L740 668 L800 628 L880 584 L930 612 L990 578 L1040 600 L1100 572 L1170 604 L1230 566 L1290 600 L1350 574 L1440 618 V900 H0 Z',
      PALETTE['ridge-far'],
    ),
    path('M880 584 L866 591.7 L872 597 L879 592 L885 599 L891 593 L896 593.2 Z', PALETTE.white),
    path(
      'M0 790 L90 752 L190 778 L300 735 L410 770 L520 735 L620 762 L720 715 L790 668 L850 605 L910 650 L960 625 L1010 556 L1060 506 L1112 552 L1150 532 L1200 566 L1262 520 L1322 572 L1372 548 L1440 596 V900 H0 Z',
      PALETTE['ridge-mid'],
    ),
    path('M1060 506 L1042 524 L1049 534 L1056 526 L1063 538 L1071 527 L1082 526 Z', PALETTE.white),
    path('M1262 520 L1236 540 L1244 548 L1252 539 L1261 552 L1270 541 L1289 544 Z', PALETTE.white),
    path('M1150 532 L1136 543 L1144 549 L1151 542 L1159 550 L1166 544 Z', PALETTE.white),
    path('M850 605 L836 619 L843 625 L850 618 L858 628 L866 619 L869 621 Z', PALETTE.white),
    // Near ridge: sunlit faces, then the faces turned away from the sun.
    path(
      'M0 836 L130 806 L270 830 L410 796 L550 826 L690 804 L830 774 L960 804 L1080 764 L1200 800 L1320 760 L1440 800 V900 H0 Z',
      PALETTE['ridge-near'],
    ),
    path('M130 806 L0 836 V900 H112 L122 870 Z', PALETTE['ridge-shade']),
    path('M410 796 L270 830 L284 900 H392 L402 860 Z', PALETTE['ridge-shade']),
    path('M830 774 L690 804 L550 826 L564 900 H812 L822 838 Z', PALETTE['ridge-shade']),
    path('M1080 764 L960 804 L974 900 H1062 L1072 828 Z', PALETTE['ridge-shade']),
    path('M1320 760 L1200 800 L1214 900 H1302 L1312 824 Z', PALETTE['ridge-shade']),
    // Caps on the two highest near peaks: white in the sun, pale ice in the shade.
    path('M1320 760 L1362 774 L1355 778 L1347 772 L1339 781 L1331 774 L1324 783 L1317 784 Z', PALETTE.white),
    path('M1080 764 L1122 778 L1115 782 L1107 776 L1099 785 L1091 778 L1084 787 L1077 788 Z', PALETTE.white),
    path('M1320 760 L1278 774 L1285 779 L1292 772 L1300 781 L1308 775 L1314 783 L1317 784 Z', PALETTE['ridge-far']),
    path('M1080 764 L1038 778 L1045 783 L1052 776 L1060 785 L1068 779 L1074 787 L1077 788 Z', PALETTE['ridge-far']),
  );

  // Pines, then the snow field in the page ground colour so the hero runs into the page below.
  for (const [x, y, size] of HERO_PINES) svg.append(pineAt(x, y, size * (0.96 + rand() * 0.08), PALETTE.pine));
  svg.append(
    path(
      'M0 874 C160 858 320 872 480 864 C640 856 780 872 940 862 C1100 852 1260 870 1440 858 V900 H0 Z',
      PALETTE['snow-50'],
    ),
  );
  return svg;
}

/** Mountain scene for the hero, the decision banner or a list thumb. */
export function mountainScene({ variant = 'banner', seed = '' } = {}) {
  if (variant === 'hero') return heroScene(seed);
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
    svgEl('stop', { offset: '0', 'stop-color': PALETTE['sky-top'] }),
    svgEl('stop', { offset: '0.6', 'stop-color': PALETTE['sky-mid'] }),
    svgEl('stop', { offset: '1', 'stop-color': PALETTE['sky-horizon'] }),
  );
  const nearId = `${id}-near`;
  const near = svgEl(
    'linearGradient',
    { id: nearId, x1: 0, y1: 0, x2: 0, y2: 1 },
    svgEl('stop', { offset: '0', 'stop-color': ridges[2] }),
    svgEl('stop', { offset: '1', 'stop-color': PALETTE['ridge-shade'] }),
  );
  svg.append(svgEl('defs', {}, sky, near), svgEl('rect', { x: 0, y: 0, width: w, height: h, fill: `url(#${id})` }));

  // Three layers from far to near. Snow caps can reach text laid over the scene, so that text
  // carries its own light plate (the decision banner's .scene-plate) instead of relying on the art.
  const bands = [
    [v.top + 0.05, 0.78],
    [v.top + 0.15, 0.86],
    [v.top + 0.28, 0.95],
  ];
  bands.forEach(([peak, base], i) => {
    const pts = ridgePoints(rand, w, h, v.peaks[i], h * peak, h * base);
    svg.append(layer(pts, h, i === 2 ? `url(#${nearId})` : ridges[i]), ...snowCaps(pts, PALETTE.white));
  });

  // Snowy foreground.
  svg.append(
    svgEl('path', {
      d: `M0 ${r1(h * 0.93)} Q${r1(w * 0.3)} ${r1(h * 0.88)} ${r1(w * 0.55)} ${r1(h * 0.92)} T${w} ${r1(h * 0.9)} V${h} H0 Z`,
      fill: PALETTE['snow-50'],
    }),
  );

  for (let i = 0; i < v.pines; i++) {
    const x = (w / v.pines) * (i + 0.5) + (rand() - 0.5) * (w / v.pines) * 0.6;
    const size = h * (0.1 + rand() * 0.08);
    svg.append(pine(x, h * (0.94 + rand() * 0.03), size, PALETTE.pine));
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

/** Brand mark (the design's, geometry unchanged): a six-armed snowflake in a navy tile. Decorative; the wordmark carries the name. */
export function snowflakeMark({ className = 'h-9 w-9' } = {}) {
  const svg = svgEl('svg', { viewBox: '0 0 40 40', 'aria-hidden': 'true', focusable: 'false', class: className });
  svg.append(svgEl('rect', { x: 0, y: 0, width: 40, height: 40, rx: 11, fill: PALETTE['night-700'] }));
  const arms = svgEl('g', { stroke: PALETTE.snow, 'stroke-width': 2.4, 'stroke-linecap': 'round', fill: 'none' });
  for (let i = 0; i < 6; i++) {
    const g = svgEl('g', { transform: `rotate(${i * 60} 20 20)` });
    g.append(svgEl('path', { d: 'M20 20 V8' }), svgEl('path', { d: 'M16.5 10.5 L20 13 L23.5 10.5' }));
    arms.append(g);
  }
  svg.append(arms, svgEl('circle', { cx: 20, cy: 20, r: 2.6, fill: PALETTE.accent }));
  return svg;
}

// Skin tones are the only fills outside PALETTE.
const SKIN = '#e8b896';
const SKIN_SHADE = '#cf9a77';

/** Round placeholder portrait of a man in the navy-on-glacier palette; decorative only (the wrapper carries the label). */
export function profileAvatar({ className = 'h-10 w-10' } = {}) {
  const svg = svgEl('svg', { viewBox: '0 0 40 40', 'aria-hidden': 'true', focusable: 'false', class: className });
  svg.append(
    svgEl('circle', { cx: 20, cy: 20, r: 20, fill: PALETTE['glacier-100'] }),
    // Shoulders and collar.
    svgEl('path', { d: 'M4 40 C4 31 11 28 20 28 C29 28 36 31 36 40 Z', fill: PALETTE['night-700'] }),
    svgEl('path', {
      d: 'M14.5 28.6 L20 34 L25.5 28.6 C23.6 28 21.9 27.8 20 27.8 C18.1 27.8 16.4 28 14.5 28.6 Z',
      fill: PALETTE['night-800'],
    }),
    // Neck, ears, head.
    svgEl('rect', { x: 16.6, y: 23, width: 6.8, height: 6, rx: 2.5, fill: SKIN_SHADE }),
    svgEl('ellipse', { cx: 12.6, cy: 18, rx: 1.7, ry: 2.6, fill: SKIN_SHADE }),
    svgEl('ellipse', { cx: 27.4, cy: 18, rx: 1.7, ry: 2.6, fill: SKIN_SHADE }),
    svgEl('ellipse', { cx: 20, cy: 17.5, rx: 7.6, ry: 9, fill: SKIN }),
    // Short hair.
    svgEl('path', {
      d: 'M12.2 16.5 C11.6 9.6 15.6 7.4 20 7.4 C24.6 7.4 28.4 9.8 27.8 16.5 C26.6 14 24.4 12.4 20 12.4 C15.8 12.4 13.4 14 12.2 16.5 Z',
      fill: PALETTE['night-800'],
    }),
    // Eyes, brows, smile.
    svgEl('circle', { cx: 16.8, cy: 18, r: 1, fill: PALETTE['night-950'] }),
    svgEl('circle', { cx: 23.2, cy: 18, r: 1, fill: PALETTE['night-950'] }),
    svgEl('path', {
      d: 'M14.8 15.4 L18.4 15.2 M21.6 15.2 L25.2 15.4',
      stroke: PALETTE['night-950'],
      'stroke-width': 0.9,
      'stroke-linecap': 'round',
      fill: 'none',
    }),
    svgEl('path', {
      d: 'M17.4 22 Q20 24.2 22.6 22',
      stroke: PALETTE['night-950'],
      'stroke-width': 0.9,
      'stroke-linecap': 'round',
      fill: 'none',
    }),
  );
  return svg;
}
