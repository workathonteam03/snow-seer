import { h } from './dom.js';
import { icon, svgEl } from './icons.js';
import { PALETTE } from './palette.js';
import { statusLabel } from '../lib/statusLabel.js';

// Complete literal class names so Tailwind keeps them in the build.
const STATUS_CLASSES = {
  GO: 'bg-green-100 text-green-800 ring-green-300',
  CAUTION: 'bg-amber-100 text-amber-800 ring-amber-300',
  'NO-GO': 'bg-red-100 text-red-800 ring-red-300',
  UNKNOWN: 'bg-slate-100 text-slate-700 ring-slate-300',
};

const STATUS_ICON = { GO: 'checkCircle', CAUTION: 'alertTriangle', 'NO-GO': 'xCircle', UNKNOWN: 'info' };

/** Tailwind text colour per status (-800 shades, AA on white and on the -50/-100 tints). */
export const STATUS_TEXT = {
  GO: 'text-green-800',
  CAUTION: 'text-amber-800',
  'NO-GO': 'text-red-800',
  UNKNOWN: 'text-slate-700',
};

const known = (status) => (status in STATUS_CLASSES ? status : 'UNKNOWN');

/** Status pill: an icon plus the status word, so the status never relies on colour alone. */
export function statusBadge(status) {
  const s = known(status);
  return h(
    'span',
    {
      className: `inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold ring-1 ${STATUS_CLASSES[s]}`,
    },
    icon(STATUS_ICON[s], { className: 'h-3.5 w-3.5' }),
    statusLabel(status),
  );
}

const RING = {
  lg: { box: 120, stroke: 10, className: 'h-32 w-32', text: 'text-xl font-extrabold tracking-tight' },
  sm: { box: 44, stroke: 5, className: 'h-11 w-11', text: 'text-sm font-bold tabular-nums' },
};

/**
 * Score ring: a track and a progress arc (length ∝ score, colour by status) with visible text inside –
 * the status word (lg) or the score (sm); "–" when there is no score. The ring is one image with an
 * aria-label like "GO, score 89 out of 100" or "No data".
 */
export function scoreRing(score, status, { size = 'lg' } = {}) {
  const s = known(status);
  const cfg = RING[size] ?? RING.lg;
  const hasScore = typeof score === 'number' && Number.isFinite(score) && s !== 'UNKNOWN';
  const value = hasScore ? Math.min(100, Math.max(0, score)) : 0;
  const r = (cfg.box - cfg.stroke) / 2;
  const c = cfg.box / 2;
  const len = Math.round(2 * Math.PI * r * 100) / 100;
  const offset = Math.round(len * (1 - value / 100) * 100) / 100;

  const svg = svgEl(
    'svg',
    {
      viewBox: `0 0 ${cfg.box} ${cfg.box}`,
      class: 'absolute inset-0 h-full w-full -rotate-90',
      'aria-hidden': 'true',
      focusable: 'false',
    },
    svgEl('circle', { cx: c, cy: c, r, fill: 'none', stroke: PALETTE['ice-200'], 'stroke-width': cfg.stroke }),
    svgEl('circle', {
      cx: c,
      cy: c,
      r,
      fill: 'none',
      stroke: PALETTE.ring[s],
      'stroke-width': cfg.stroke,
      'stroke-linecap': 'round',
      'stroke-dasharray': len,
      'stroke-dashoffset': offset,
    }),
  );
  const label = size === 'sm' ? (hasScore ? String(value) : '–') : s === 'UNKNOWN' ? '–' : statusLabel(s);
  return h(
    'div',
    {
      role: 'img',
      'aria-label': hasScore ? `${statusLabel(s)}, score ${value} out of 100` : 'No data',
      className: `relative inline-flex shrink-0 items-center justify-center ${cfg.className}`,
    },
    svg,
    h('span', { className: `relative ${cfg.text} ${STATUS_TEXT[s]}` }, label),
  );
}

const POWDER_LABEL = 'Powder alarm: more than 15 cm of fresh snow';
const POWDER_SIZE = {
  sm: 'gap-1 px-2 py-0.5 text-[11px]',
  md: 'gap-1.5 px-2.5 py-1 text-xs',
};

/**
 * Snowflake + "POWDER ALARM" pill (fresh snow above 15 cm): the snowflake is decorative, the words are text,
 * so it never relies on colour or the emoji alone. The glow animation lives in style.css (.powder-alarm).
 */
export function powderBadge({ size = 'md' } = {}) {
  return h(
    'span',
    {
      'data-testid': 'powder-alarm',
      title: POWDER_LABEL,
      'aria-label': POWDER_LABEL,
      className: `powder-alarm inline-flex items-center whitespace-nowrap rounded-full bg-navy-700 font-extrabold uppercase tracking-wide text-white ${POWDER_SIZE[size] ?? POWDER_SIZE.md}`,
    },
    h('span', { 'aria-hidden': 'true' }, '\u2744\uFE0F'),
    'POWDER ALARM',
  );
}
