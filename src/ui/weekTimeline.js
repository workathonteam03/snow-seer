import { h, fmtValue } from './dom.js';
import { svgEl, icon } from './icons.js';
import { statusBadge, powderBadge } from './badges.js';
import { PALETTE } from './palette.js';
import { SKIER_PROFILES } from '../lib/decision.js';
import { formatDayLabel, relativeDayLabel, todayISO } from '../lib/dates.js';

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const TROPHY = '\u{1F3C6}';
// The trend is drawn in a viewBox of 100 units per day column and 60 units high. The columns are equal (1fr with one
// minimum width) and the svg spans the track plus one column gap (style.css, .week__trend), so a point at
// x = 50 + 100 i sits over the centre of column i.
const COL_UNITS = 100;
const TREND_H = 60;
const x = (i) => i * COL_UNITS + COL_UNITS / 2;
const y = (score) => 55 - score * 0.5;

/**
 * Match Score trend: one polyline per run of consecutive known scores, so missing days break the line.
 * The SVG stretches over the day strip (preserveAspectRatio none), so each point sits above its day column.
 */
function trend(week) {
  const runs = [];
  let run = [];
  week.forEach((d, i) => {
    if (isNum(d.score)) run.push(`${x(i)},${y(d.score)}`);
    else if (run.length) {
      runs.push(run);
      run = [];
    }
  });
  if (run.length) runs.push(run);
  const label = week.map((d) => `${formatDayLabel(d.date)} ${isNum(d.score) ? d.score : 'no data'}`).join(', ');
  return svgEl(
    'svg',
    {
      viewBox: `0 0 ${week.length * COL_UNITS} ${TREND_H}`,
      role: 'img',
      'aria-label': `Match Score trend: ${label}`,
      'data-testid': 'score-trend',
      class: 'week__trend',
      preserveAspectRatio: 'none',
    },
    ...runs.map((points) =>
      svgEl('polyline', {
        points: points.join(' '),
        fill: 'none',
        stroke: PALETTE['accent-ink'],
        'stroke-width': 3,
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round',
        'vector-effect': 'non-scaling-stroke',
      }),
    ),
  );
}

/** One day of the strip: ribbon (golden only), day and relative label, status, Match Score, snow, powder alarm. */
function dayButton(d, { selected, golden, today, onDate }) {
  const relative = relativeDayLabel(d.date, today);
  return h(
    'li',
    {},
    h(
      'button',
      {
        type: 'button',
        dataset: { date: d.date },
        'aria-pressed': selected ? 'true' : 'false',
        className: `week-day${golden ? ' week-day--golden' : ''}`,
        onClick: () => onDate?.(d.date),
      },
      golden
        ? h('span', { 'data-testid': 'golden-day', className: 'golden week-day__ribbon' }, `GOLDEN SKI DAY ${TROPHY}`)
        : null,
      h(
        'span',
        { className: 'week-day__when' },
        h('span', { className: 't-sm font-bold' }, formatDayLabel(d.date)),
        relative ? h('span', { className: 't-xs muted' }, relative) : null,
      ),
      statusBadge(d.status),
      h(
        'span',
        { className: 't-lg num' },
        h('span', { className: 'sr-only' }, 'Match Score '),
        isNum(d.score) ? [String(d.score), h('span', { className: 't-xs muted' }, '/100')] : '—',
      ),
      h(
        'span',
        { className: 't-sm num week-day__snow' },
        icon('snow', { className: 'h-4 w-4 text-ink-muted' }),
        fmtValue(d.snowfallCm, 0, 'cm'),
        isNum(d.snowfallCm) ? h('span', { className: 'sr-only' }, ' fresh snow') : null,
      ),
      d.powderAlarm ? powderBadge({ size: 'sm' }) : null,
    ),
  );
}

/**
 * 7-day outlook for the selected resort: a score trend line over a grid strip of days with status, Match Score,
 * snow, the powder alarm and the GOLDEN SKI DAY ribbon. `handlers.onDate(date)` selects a day.
 */
export function renderWeekTimeline(container, state, handlers = {}) {
  const row = state.rows.find((r) => r.resort.id === state.selectedResortId);
  container.replaceChildren();
  if (!row || !row.week || row.week.length === 0) {
    container.hidden = true;
    return;
  }
  container.hidden = false;
  const { week, goldenDay } = row;
  const today = todayISO();
  const level = row.decision?.level ?? state.level;

  const days = week.map((d) =>
    dayButton(d, {
      selected: d.date === state.date,
      golden: goldenDay?.date === d.date,
      today,
      onDate: handlers.onDate,
    }),
  );

  container.append(
    h(
      'div',
      { className: 'card week' },
      h(
        'header',
        { className: 'week__head' },
        h('h2', { className: 'card-title' }, '7-day outlook'),
        h('p', { className: 't-sm muted' }, `Match Score for ${SKIER_PROFILES[level]?.label ?? level}`),
      ),
      // The one horizontal scroller: the strip scrolls inside the card on a narrow screen. Its padding keeps the
      // focus ring and the ring of the pressed day unclipped.
      h(
        'div',
        { className: 'week__scroll overflow-x-auto', dataset: { testid: 'week-scroller' } },
        h(
          'div',
          { className: 'week__track', style: `--week-days:${week.length}` },
          trend(week),
          h('ol', { className: 'week__days' }, ...days),
        ),
      ),
      goldenDay ? null : h('p', { className: 't-sm muted' }, 'No golden ski day this week'),
    ),
  );
}
