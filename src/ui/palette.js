// Design colours as hex. Every entry mirrors a `--color-*` token in the @theme block of src/style.css
// (tests/palette.test.js pins the two lists one to one); the SVG illustrations need them as literal fills.
// The "bluebird day" palette: light grounds, navy ink, one electric accent.

const COLORS = {
  // Navy: small dark accents only (the brand mark, the primary button, the pressed segment).
  'night-950': '#050a18',
  'night-900': '#0a1330',
  'night-800': '#111d42',
  'night-700': '#1c2b5a',
  // The morning scene (hero art): clear sky to dawn warmth behind sunlit peaks.
  'sky-top': '#a8d8ff',
  'sky-mid': '#d4ecff',
  'sky-horizon': '#fde9df',
  'dawn-peach': '#ffc9a8',
  'dawn-pink': '#ffb8cc',
  sun: '#fff4d6',
  'ridge-far': '#c9d8f0',
  'ridge-mid': '#9fb6df',
  'ridge-near': '#7391c9',
  'ridge-shade': '#5a78b3',
  pine: '#2b4a78',
  // Light grounds and rules.
  white: '#ffffff',
  'snow-50': '#f6f9fd',
  'glacier-50': '#f4f8fd',
  'glacier-100': '#e8f0fa',
  'frost-100': '#e6f1fc',
  line: '#d3e0f0',
  'line-strong': '#7a8cab',
  // Text.
  ink: '#0b1530',
  'ink-muted': '#44526f',
  snow: '#f5f9ff',
  // The one electric accent.
  accent: '#2ee6ff',
  'accent-hover': '#8af2ff',
  'accent-ink': '#0b6a85',
  'on-accent': '#050a18',
  focus: '#0e7490',
  // Verdicts: graphic colour, ink text, tint ground.
  go: '#15803d',
  'go-ink': '#166534',
  'go-tint': '#dcfce7',
  maybe: '#c2610a',
  'maybe-ink': '#92400e',
  'maybe-tint': '#fef3c7',
  nogo: '#dc2626',
  'nogo-ink': '#991b1b',
  'nogo-tint': '#fee2e2',
  // Golden ski day.
  gold: '#facc15',
  'gold-ink': '#422006',
  'gold-line': '#a16207',
  // Alerts.
  'warn-tint': '#fef3c7',
  'warn-ink': '#78350f',
  'warn-line': '#f59e0b',
  'danger-fill': '#b91c1c',
};

// The ring stroke of each status (the hex of go, maybe, nogo and line-strong; ≥ 3:1 on white).
const STATUS_RING = Object.freeze({
  GO: COLORS.go,
  CAUTION: COLORS.maybe,
  'NO-GO': COLORS.nogo,
  UNKNOWN: COLORS['line-strong'],
});

export const PALETTE = Object.freeze({ ...COLORS, ring: STATUS_RING });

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
