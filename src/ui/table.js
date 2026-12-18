import { h, fmtValue } from './dom.js';
import { statusBadge, scoreRing, powderBadge } from './badges.js';
import { icon } from './icons.js';
import { formatDayLabel } from '../lib/dates.js';
import { openSkiMapLink } from './openSkiMapLink.js';
import { liftsRunsLabel } from '../lib/resortFacts.js';
import { EMPTY_LIST_MESSAGE } from './emptyState.js';
import { rowNavigate } from './rowNav.js';

const TH = 'px-2 py-3 text-left';
const TD_WRAP = 'px-2 py-2.5 text-sm';
const TD = `${TD_WRAP} whitespace-nowrap`;

/** Resort table (shown from `lg`), in ranked order. `handlers`: resortHref(id) gives the resort-detail link of a name, onToggleCompare(id). The Resort cell wraps; other cells stay on one line, so all columns fit from `lg`. */
export function renderTable(container, state, handlers) {
  const { rows, loading, compareIds, selectedResortId } = state;

  if (loading.resorts && rows.length === 0) {
    container.replaceChildren(
      h(
        'p',
        { className: 'p-6 t-sm muted' },
        h('span', { className: 'spinner mr-2', 'aria-hidden': 'true' }),
        'Finding ski resorts nearby…',
      ),
    );
    return;
  }
  if (rows.length === 0) {
    container.replaceChildren(
      h('p', { className: 'p-6 t-sm muted' }, state.location == null ? EMPTY_LIST_MESSAGE : 'No resorts loaded yet.'),
    );
    return;
  }

  const full = compareIds.length >= 2;
  const body = rows.map((row, i) => {
    const { resort, conditions: c, decision, score, powderAlarm, goldenDay } = row;
    const selected = resort.id === selectedResortId;
    const checked = compareIds.includes(resort.id);
    const size = liftsRunsLabel(resort);
    return h(
      'tr',
      {
        className: 'cursor-pointer',
        'aria-selected': selected ? 'true' : 'false',
        onClick: rowNavigate(handlers.resortHref(resort.id)),
      },
      h('td', { className: `${TD} font-bold tabular-nums` }, String(i + 1)),
      h(
        'td',
        { className: TD },
        // The label is the 44 px target; rowNavigate ignores clicks inside a label, so a tap only toggles compare.
        h(
          'label',
          { className: 'cell-check' },
          h('input', {
            type: 'checkbox',
            className: 'h-4 w-4',
            'aria-label': `Compare ${resort.name}`,
            checked,
            disabled: full && !checked,
            onChange: () => handlers.onToggleCompare(resort.id),
          }),
        ),
      ),
      h(
        'td',
        { className: `${TD_WRAP} font-medium` },
        h(
          'span',
          { className: 'flex min-w-40 flex-wrap items-center gap-x-2 gap-y-1' },
          h(
            'a',
            {
              href: handlers.resortHref(resort.id),
              className: 'resort-title inline-flex min-h-11 min-w-11 items-center text-left wrap-anywhere',
            },
            resort.name,
          ),
          openSkiMapLink(resort),
          !loading.weather && powderAlarm ? powderBadge({ size: 'sm' }) : null,
        ),
        resort.originalName ? h('span', { className: 'block resort-meta' }, resort.originalName) : null,
        size ? h('span', { 'data-testid': 'resort-size', className: 'block resort-meta' }, size) : null,
      ),
      h('td', { className: `${TD} text-right tabular-nums` }, fmtValue(resort.distanceKm, 1)),
      h('td', { className: `${TD} text-right tabular-nums` }, loading.weather ? '…' : fmtValue(c?.temperatureC, 1)),
      h('td', { className: `${TD} text-right tabular-nums` }, loading.weather ? '…' : fmtValue(c?.snowfallCm, 1)),
      h('td', { className: `${TD} text-right tabular-nums` }, loading.weather ? '…' : fmtValue(c?.snowDepthCm, 0)),
      h('td', { className: `${TD} text-right tabular-nums` }, loading.weather ? '…' : fmtValue(c?.windKmh, 0)),
      h(
        'td',
        { className: TD },
        loading.weather
          ? h('span', { className: 'spinner', 'aria-label': 'Loading weather' })
          : statusBadge(decision.status),
      ),
      h('td', { className: TD }, loading.weather ? '…' : scoreRing(score, decision.status, { size: 'sm' })),
      h(
        'td',
        { className: TD },
        goldenDay
          ? h(
              'span',
              { className: 'golden' },
              icon('star', { className: 'h-3.5 w-3.5' }),
              formatDayLabel(goldenDay.date),
            )
          : '—',
      ),
    );
  });

  const table = h(
    'table',
    { className: 'data-table min-w-full' },
    h(
      'thead',
      {},
      h(
        'tr',
        {},
        h('th', { className: TH, scope: 'col' }, '#'),
        h(
          'th',
          { className: TH, scope: 'col' },
          h('span', { className: 'sr-only' }, 'Compare'),
          icon('compare', { className: 'h-4 w-4' }),
        ),
        h('th', { className: TH, scope: 'col' }, 'Resort'),
        h('th', { className: `${TH} text-right`, scope: 'col' }, 'Distance (km, straight line)'),
        h('th', { className: `${TH} text-right`, scope: 'col' }, 'Temp (°C)'),
        h('th', { className: `${TH} text-right`, scope: 'col' }, 'Snow (cm/24 h)'),
        h('th', { className: `${TH} text-right`, scope: 'col' }, 'Snow depth (cm)'),
        h('th', { className: `${TH} text-right`, scope: 'col' }, 'Wind (km/h)'),
        h('th', { className: TH, scope: 'col' }, 'Status'),
        h('th', { className: TH, scope: 'col' }, 'Score'),
        h('th', { className: TH, scope: 'col' }, 'Golden ski day'),
      ),
    ),
    h('tbody', {}, ...body),
  );
  container.replaceChildren(table);
}
