import { h } from './dom.js';
import { svgEl } from './icons.js';
import { statusBadge, powderBadge } from './badges.js';
import { PALETTE } from './palette.js';
import { formatDayLabel } from '../lib/dates.js';

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const TROPHY = '\u{1F3C6}';
const STEP = 100;
const x = (i) => i * STEP + STEP / 2;
const y = (score) => 55 - score * 0.5;

/** Match Score trend: one polyline per run of consecutive known scores, so missing days break the line. */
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
      viewBox: '0 0 700 60',
      role: 'img',
      'aria-label': `Match Score trend: ${label}`,
      'data-testid': 'score-trend',
      class: 'h-14 w-full',
      preserveAspectRatio: 'none',
    },
    ...runs.map((points) =>
      svgEl('polyline', {
        points: points.join(' '),
        fill: 'none',
        stroke: PALETTE['navy-700'],
        'stroke-width': 3,
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round',
        'vector-effect': 'non-scaling-stroke',
      }),
    ),
  );
}

/**
 * 7-day outlook for the selected resort: a score trend line and a day strip with status, Match Score,
 * the powder alarm and the GOLDEN SKI DAY ribbon. `handlers.onDate(date)` selects a day.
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

  const days = week.map((d) => {
    const selected = d.date === state.date;
    const golden = goldenDay?.date === d.date;
    return h(
      'li',
      { className: 'shrink-0' },
      h(
        'button',
        {
          type: 'button',
          dataset: { date: d.date },
          'aria-pressed': selected ? 'true' : 'false',
          className: `flex h-full w-32 flex-col items-center gap-1.5 rounded-2xl px-2 py-3 text-center text-navy-900 ring-1 hover:bg-ice-50 ${
            selected
              ? 'bg-ice-100 ring-2 ring-navy-800'
              : golden
                ? 'bg-white ring-2 ring-amber-400'
                : 'bg-white ring-ice-200'
          }`,
          onClick: () => handlers.onDate?.(d.date),
        },
        h('span', { className: 'text-sm font-semibold' }, formatDayLabel(d.date)),
        statusBadge(d.status),
        h('span', { className: 'text-sm font-bold tabular-nums' }, isNum(d.score) ? `${d.score}/100` : '—'),
        d.powderAlarm ? powderBadge({ size: 'sm' }) : null,
        golden
          ? h(
              'span',
              {
                'data-testid': 'golden-day',
                className:
                  'rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-extrabold tracking-wide text-amber-900 ring-1 ring-amber-300',
              },
              `GOLDEN SKI DAY ${TROPHY}`,
            )
          : null,
      ),
    );
  });

  container.append(
    h(
      'div',
      { className: 'space-y-3 rounded-3xl bg-white p-4 shadow-sm ring-1 ring-ice-200' },
      h('h2', { className: 'text-lg font-bold text-navy-900' }, `7-day outlook – ${row.resort.name}`),
      h('div', { className: 'overflow-x-auto' }, h('div', { className: 'min-w-[56rem]' }, trend(week))),
      h('ol', { className: 'flex gap-2 overflow-x-auto pb-1' }, ...days),
      goldenDay ? null : h('p', { className: 'text-sm text-slate-600' }, 'No golden ski day this week'),
    ),
  );
}
