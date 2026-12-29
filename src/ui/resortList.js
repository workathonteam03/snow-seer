import { h, fmtValue, fmtDistance } from './dom.js';
import { statusBadge, scoreRing, powderBadge } from './badges.js';
import { icon } from './icons.js';
import { formatDayLabel } from '../lib/dates.js';
import { openSkiMapLink } from './openSkiMapLink.js';
import { liftsRunsLabel } from '../lib/resortFacts.js';
import { sortRows } from '../lib/ranking.js';
import { EMPTY_LIST_MESSAGE } from './emptyState.js';
import { rowNavigate } from './rowNav.js';

/** One measured value: its icon, a screen-reader label and the text. `modifier` places it in the wide grid. */
function stat(modifier, iconName, label, value, props = {}) {
  return h(
    'span',
    { className: `resort-row__stat resort-row__stat--${modifier}`, ...props },
    icon(iconName, { className: 'icon' }),
    label ? h('span', { className: 'sr-only' }, `${label}: `) : null,
    value,
  );
}

function message(...children) {
  return h('li', { className: 'row-card t-sm muted' }, ...children);
}

/**
 * Ranked resort rows, one `li.resort-row.row-card` per resort and one list for every width: a card below
 * 1200 px, a grid row under the `.resort-head-row` column header from 1200 px (style.css).
 * `state.rows` is in recommended order and gives each row its rank; `state.sort` only changes the display order.
 * Ids key every action.
 * `handlers`: resortHref(id) gives the resort-detail link of a name, onToggleCompare(id).
 */
export function renderResortCards(container, state, handlers) {
  const { rows, loading, compareIds, selectedResortId } = state;

  if (loading.resorts && rows.length === 0) {
    container.replaceChildren(
      message(h('span', { className: 'spinner mr-2', 'aria-hidden': 'true' }), 'Finding ski resorts nearby…'),
    );
    return;
  }
  if (rows.length === 0) {
    container.replaceChildren(message(state.location == null ? EMPTY_LIST_MESSAGE : 'No resorts loaded yet.'));
    return;
  }

  const full = compareIds.length >= 2;
  const wait = (text) => (loading.weather ? '…' : text);
  const rankById = new Map(rows.map((row, i) => [row.resort.id, i + 1]));
  container.replaceChildren(
    ...sortRows(rows, state.sort).map((row) => {
      const { resort, conditions: c, decision, score, powderAlarm, goldenDay } = row;
      const checked = compareIds.includes(resort.id);
      const size = liftsRunsLabel(resort);
      return h(
        'li',
        {
          dataset: { resortId: resort.id },
          'aria-current': resort.id === selectedResortId ? 'true' : null,
          onClick: rowNavigate(handlers.resortHref(resort.id)),
          className: 'resort-row row-card',
        },
        h(
          'span',
          { className: 'resort-row__rank' },
          h('span', { className: 'sr-only' }, 'Rank '),
          rankById.get(resort.id),
        ),
        h(
          'div',
          { className: 'resort-row__name' },
          h(
            'div',
            { className: 'resort-row__line' },
            h('a', { href: handlers.resortHref(resort.id), className: 'resort-row__title' }, resort.name),
            openSkiMapLink(resort),
            !loading.weather && powderAlarm ? powderBadge() : null,
          ),
          resort.originalName ? h('p', { className: 'resort-row__orig' }, resort.originalName) : null,
          Number.isFinite(resort.distanceKm)
            ? h('p', { className: 'resort-row__dist' }, fmtDistance(resort.distanceKm))
            : null,
          h(
            'p',
            { className: 'resort-row__golden' },
            goldenDay
              ? h(
                  'span',
                  { className: 'golden' },
                  icon('star', { className: 'h-3.5 w-3.5' }),
                  `Golden ski day ${formatDayLabel(goldenDay.date)}`,
                )
              : 'Golden ski day: —',
          ),
        ),
        h('div', { className: 'resort-row__status' }, loading.weather ? null : statusBadge(decision.status)),
        h(
          'div',
          { className: 'resort-row__score' },
          loading.weather
            ? h('span', { className: 'spinner', 'aria-label': 'Loading weather' })
            : scoreRing(score, decision.status, { size: 'sm' }),
        ),
        h(
          'div',
          { className: 'resort-row__stats' },
          stat('snow', 'snow', 'Fresh snow', wait(fmtValue(c?.snowfallCm, 1, 'cm'))),
          stat('wind', 'wind', 'Wind', wait(fmtValue(c?.windKmh, 0, 'km/h'))),
          size ? stat('lifts', 'lift', null, size, { 'data-testid': 'resort-size' }) : null,
        ),
        h(
          'div',
          { className: 'resort-row__compare' },
          h(
            'label',
            { className: 'check' },
            h('input', {
              type: 'checkbox',
              'aria-label': `Compare ${resort.name}`,
              checked,
              disabled: full && !checked,
              onChange: () => handlers.onToggleCompare(resort.id),
            }),
            'Compare',
          ),
        ),
      );
    }),
  );
}
