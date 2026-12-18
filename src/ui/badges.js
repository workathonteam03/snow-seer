import { h } from './dom.js';
import { icon, svgEl } from './icons.js';
import { statusLabel } from '../lib/statusLabel.js';

// The status modifier of the shared classes in style.css (.status--*, .score-ring.is-*). Complete literal names.
const STATUS_MOD = { GO: 'go', CAUTION: 'maybe', 'NO-GO': 'nogo', UNKNOWN: 'unknown' };

const STATUS_ICON = { GO: 'checkCircle', CAUTION: 'alertTriangle', 'NO-GO': 'xCircle', UNKNOWN: 'info' };

const known = (status) => (Object.hasOwn(STATUS_MOD, status) ? status : 'UNKNOWN');

/** Status pill: an icon plus the status word, so the status never relies on colour alone. */
export function statusBadge(status) {
  const s = known(status);
  return h(
    'span',
    { className: `status status--${STATUS_MOD[s]}` },
    icon(STATUS_ICON[s], { className: 'h-4 w-4' }),
    statusLabel(status),
  );
}

// The ring is drawn in a 120 x 120 box: radius 52, so the full circle is 326.73 long.
const RING_RADIUS = 52;
const RING_LENGTH = 326.73;

/**
 * Score ring: a track and a progress arc (length ∝ score, colour by status through CSS) with the score inside
 * (lg adds a "/ 100" unit; the big verdict word sits beside it, in the decision card); "–" when there is no score.
 * The ring is one image with an aria-label like "GO, score 89 out of 100" or "No data".
 */
export function scoreRing(score, status, { size = 'lg' } = {}) {
  const s = known(status);
  const large = size !== 'sm';
  const hasScore = typeof score === 'number' && Number.isFinite(score) && s !== 'UNKNOWN';
  const value = hasScore ? Math.min(100, Math.max(0, score)) : 0;
  const offset = Math.round(RING_LENGTH * (1 - value / 100) * 100) / 100;

  const svg = svgEl(
    'svg',
    { viewBox: '0 0 120 120', 'aria-hidden': 'true', focusable: 'false' },
    svgEl('circle', { class: 'score-ring__track', cx: 60, cy: 60, r: RING_RADIUS }),
    svgEl('circle', {
      class: 'score-ring__arc',
      cx: 60,
      cy: 60,
      r: RING_RADIUS,
      'stroke-dasharray': RING_LENGTH,
      'stroke-dashoffset': offset,
    }),
  );
  const label = hasScore ? String(value) : '–';
  const modifier = s === 'UNKNOWN' ? '' : ` is-${STATUS_MOD[s]}`;
  return h(
    'div',
    {
      role: 'img',
      'aria-label': hasScore ? `${statusLabel(s)}, score ${value} out of 100` : 'No data',
      className: `score-ring${large ? ' score-ring--lg' : ''}${modifier}`,
    },
    svg,
    h(
      'span',
      { className: 'score-ring__value' },
      label,
      large && hasScore ? h('span', { className: 'score-ring__unit' }, '/ 100') : null,
    ),
  );
}

const POWDER_LABEL = 'Powder alarm: more than 15 cm of fresh snow';
// sm sits in the 112 px content box of a week tile, where the nowrap pill (about 145 px) would spill over the border:
// tighter padding, and the words wrap inside the tile instead of overflowing (same trick as the golden ribbon).
const POWDER_SIZE = { sm: ' px-2 text-[11px] max-w-full whitespace-normal text-center', md: '' };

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
      className: `powder-alarm${POWDER_SIZE[size] ?? POWDER_SIZE.md}`,
    },
    h('span', { 'aria-hidden': 'true' }, '\u2744\uFE0F'),
    'POWDER ALARM',
  );
}
