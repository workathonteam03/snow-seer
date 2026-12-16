// Local inline-SVG icons: simple geometric strokes drawn for this app (24 × 24, stroke currentColor).
// SVG needs createElementNS; dom.js `h()` would create unknown HTML elements instead.

export const SVG_NS = 'http://www.w3.org/2000/svg';

/** Create an SVG-namespace element with string attributes. */
export function svgEl(tag, attrs = {}, ...children) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value !== undefined && value !== null) el.setAttribute(key, String(value));
  }
  for (const child of children) if (child) el.append(child);
  return el;
}

const P = (d) => ['path', { d }];
const C = (cx, cy, r) => ['circle', { cx, cy, r }];
const L = (x1, y1, x2, y2) => ['line', { x1, y1, x2, y2 }];

const SHAPES = {
  snowflake: [
    L(12, 2, 12, 22),
    L(3.3, 7, 20.7, 17),
    L(3.3, 17, 20.7, 7),
    P('M9 4l3 2 3-2'),
    P('M9 20l3-2 3 2'),
    P('M4 10.5l2.6-.5-.9-3'),
    P('M20 13.5l-2.6.5.9 3'),
    P('M4 13.5l2.6.5-.9 3'),
    P('M20 10.5l-2.6-.5.9-3'),
  ],
  pin: [P('M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z'), C(12, 9.5, 2.5)],
  locate: [
    C(12, 12, 7),
    C(12, 12, 2.5),
    L(12, 1.5, 12, 5),
    L(12, 19, 12, 22.5),
    L(1.5, 12, 5, 12),
    L(19, 12, 22.5, 12),
  ],
  search: [C(10.5, 10.5, 6.5), L(15.5, 15.5, 21, 21)],
  arrowRight: [L(4, 12, 20, 12), P('M14 6l6 6-6 6')],
  thermometer: [P('M10 4a2 2 0 0 1 4 0v9.3a4 4 0 1 1-4 0z'), L(12, 9, 12, 16)],
  wind: [P('M3 8h11a3 3 0 1 0-3-3'), P('M3 12h16a3 3 0 1 1-3 3'), L(3, 16, 10, 16)],
  snow: [
    P('M7 14a4 4 0 0 1 .6-8 5.5 5.5 0 0 1 10.6 1.5A3.3 3.3 0 0 1 17.5 14z'),
    C(8, 18, 0.6),
    C(12, 19.5, 0.6),
    C(16, 18, 0.6),
    C(10, 22, 0.6),
    C(14, 22, 0.6),
  ],
  // A measuring stake with tick marks, standing in the snow.
  depth: [
    L(8, 2, 8, 17),
    L(8, 5, 11, 5),
    L(8, 9, 13, 9),
    L(8, 13, 11, 13),
    P('M2 19c3.3-2.5 6.7-2.5 10 0s6.7 2.5 10 0'),
  ],
  mountain: [P('M2 20l7-12 4 6 3-4 6 10z'), P('M7.2 11l1.8 1.5 1.6-1.5')],
  ruler: [P('M3 16L16 3l5 5L8 21z'), L(7, 12, 9, 14), L(10, 9, 12, 11), L(13, 6, 15, 8)],
  alertTriangle: [P('M12 3l10 18H2z'), L(12, 10, 12, 14), C(12, 17.5, 0.5)],
  alertOctagon: [P('M8 2h8l6 6v8l-6 6H8l-6-6V8z'), L(12, 7, 12, 13), C(12, 16.5, 0.5)],
  info: [C(12, 12, 10), L(12, 11, 12, 17), C(12, 7.5, 0.5)],
  checkCircle: [C(12, 12, 10), P('M7.5 12.5l3 3 6-6.5')],
  xCircle: [C(12, 12, 10), L(8.5, 8.5, 15.5, 15.5), L(15.5, 8.5, 8.5, 15.5)],
  x: [L(6, 6, 18, 18), L(18, 6, 6, 18)],
  star: [P('M12 2.5l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4l-5.9 3.1 1.2-6.5-4.8-4.6 6.6-.9z')],
  sparkles: [
    P('M10 3l1.8 5.2L17 10l-5.2 1.8L10 17l-1.8-5.2L3 10l5.2-1.8z'),
    P('M18 14l.9 2.1L21 17l-2.1.9L18 20l-.9-2.1L15 17l2.1-.9z'),
  ],
  chevronDown: [P('M6 9l6 6 6-6')],
  compare: [P('M4 8h14l-4-4'), P('M20 16H6l4 4')],
  externalLink: [P('M14 4h6v6'), L(20, 4, 11, 13), P('M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5')],
  lift: [L(2, 5, 22, 5), L(12, 5, 12, 10), ['rect', { x: 7, y: 10, width: 10, height: 9, rx: 1.5 }], L(7, 14, 17, 14)],
  calendar: [['rect', { x: 3, y: 5, width: 18, height: 16, rx: 2 }], L(3, 10, 21, 10), L(8, 3, 8, 7), L(16, 3, 16, 7)],
};

export const ICON_NAMES = Object.freeze(Object.keys(SHAPES));

/**
 * One icon as an `<svg>`. Decorative (`aria-hidden`) unless `title` is given, which makes it
 * `role="img"` with a `<title>`. Throws for an unknown name (programmer error).
 */
export function icon(name, { className = 'h-5 w-5', title } = {}) {
  const shapes = SHAPES[name];
  if (!shapes) throw new Error(`Unknown icon: ${name}`);
  const svg = svgEl('svg', {
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': 2,
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    class: className,
  });
  if (title) {
    svg.setAttribute('role', 'img');
    svg.append(svgEl('title', {}, document.createTextNode(title)));
  } else {
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
  }
  for (const [tag, attrs] of shapes) svg.append(svgEl(tag, attrs));
  return svg;
}
