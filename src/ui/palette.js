// Design tokens as hex. The navy-* / ice-* values mirror the @theme block in src/style.css
// (tests/palette.test.js pins that they match); the SVG illustrations need them as literal fills.

const STATUS_RING = Object.freeze({
  GO: '#16a34a', // green-600
  CAUTION: '#d97706', // amber-600
  'NO-GO': '#dc2626', // red-600
  UNKNOWN: '#64748b', // slate-500 (slate-400 is below 3:1 on white)
});

export const PALETTE = Object.freeze({
  white: '#ffffff',
  'navy-950': '#0a1830',
  'navy-900': '#0f2240',
  'navy-800': '#17305a',
  'navy-700': '#24467a',
  'ice-50': '#f4f8fc',
  'ice-100': '#e8f1fa',
  'ice-200': '#d3e4f5',
  // Illustration colours.
  'sky-top': '#24467a',
  'sky-mid': '#4f7fb8',
  'sky-low': '#a9c8e8',
  'ridge-far': '#8fb0d6',
  'ridge-mid': '#5d82b3',
  'ridge-near': '#2f5287',
  snow: '#f4f8fc',
  pine: '#1d3b3a',
  'pine-dark': '#142b2a',
  // Tailwind colours used for text and surfaces (contrast-checked in the tests).
  'slate-100': '#f1f5f9',
  'slate-600': '#475569',
  'slate-700': '#334155',
  'green-50': '#f0fdf4',
  'green-100': '#dcfce7',
  'green-800': '#166534',
  'amber-50': '#fffbeb',
  'amber-100': '#fef3c7',
  'amber-800': '#92400e',
  'amber-900': '#78350f',
  'red-50': '#fef2f2',
  'red-100': '#fee2e2',
  'red-800': '#991b1b',
  ring: STATUS_RING,
});

function channel(c) {
  const v = c / 255;
  return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
}

function luminance(hex) {
  let h = String(hex).replace('#', '');
  if (h.length === 3) h = [...h].map((c) => c + c).join('');
  const n = Number.parseInt(h, 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map(channel);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG 2 contrast ratio between two hex colours (1 … 21). */
export function contrastRatio(hexA, hexB) {
  const [hi, lo] = [luminance(hexA), luminance(hexB)].sort((a, b) => b - a);
  return (hi + 0.05) / (lo + 0.05);
}
