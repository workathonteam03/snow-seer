import { h, fmtValue, fmtDistance } from './dom.js';
import { statusBadge, scoreRing, powderBadge } from './badges.js';
import { icon } from './icons.js';
import { mountainScene } from './illustrations.js';
import { formatDayLabel } from '../lib/dates.js';
import { openSkiMapLink } from './openSkiMapLink.js';
import { resortFacts, countLabel } from '../lib/resortFacts.js';
import { EMPTY_LIST_MESSAGE } from './emptyState.js';
import { rowNavigate } from './rowNav.js';

function stat(iconName, label, value) {
  return h(
    'span',
    { className: 'resort-stat' },
    h('span', { className: 'text-ink-muted' }, icon(iconName, { className: 'h-4 w-4' })),
    h('span', { className: 'sr-only' }, `${label}: `),
    h('span', {}, value),
  );
}

function message(...children) {
  return h('li', { className: 'card t-sm muted' }, ...children);
}

/**
 * Ranked resort cards (shown below `lg`). `state.rows` is already ranked; ids key every action.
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
  container.replaceChildren(
    ...rows.map((row, i) => {
      const { resort, conditions: c, decision, score, powderAlarm, goldenDay } = row;
      const selected = resort.id === selectedResortId;
      const checked = compareIds.includes(resort.id);
      const facts = resortFacts(resort);
      return h(
        'li',
        {
          dataset: { resortId: resort.id },
          'aria-current': selected ? 'true' : null,
          onClick: rowNavigate(handlers.resortHref(resort.id)),
          className: 'resort-card',
        },
        h(
          'div',
          { className: 'flex items-start gap-3' },
          h(
            'div',
            { className: 'relative h-20 w-20 shrink-0 overflow-hidden rounded-lg' },
            mountainScene({ variant: 'thumb', seed: resort.id }),
            h(
              'span',
              { 'aria-label': `Rank ${i + 1}`, className: 'rank-badge absolute left-1.5 top-1.5' },
              String(i + 1),
            ),
          ),
          h(
            'div',
            { className: 'min-w-0 flex-1' },
            h(
              'div',
              { className: 'flex items-start justify-between gap-2' },
              h(
                'div',
                { className: 'min-w-0' },
                h(
                  'div',
                  { className: 'flex flex-wrap items-center gap-2' },
                  h(
                    'a',
                    {
                      href: handlers.resortHref(resort.id),
                      className: 'resort-title inline-flex min-h-11 items-center text-left wrap-anywhere',
                    },
                    resort.name,
                  ),
                  openSkiMapLink(resort),
                  !loading.weather && powderAlarm ? powderBadge({ size: 'sm' }) : null,
                ),
                resort.originalName ? h('p', { className: 'resort-meta' }, resort.originalName) : null,
                h('p', { className: 'resort-meta' }, fmtDistance(resort.distanceKm)),
              ),
              loading.weather
                ? h('span', { className: 'spinner', 'aria-label': 'Loading weather' })
                : scoreRing(score, decision.status, { size: 'sm' }),
            ),
            h(
              'div',
              { className: 'mt-2 flex flex-wrap items-center gap-x-3 gap-y-1' },
              loading.weather ? null : statusBadge(decision.status),
              stat('snow', 'Fresh snow', wait(fmtValue(c?.snowfallCm, 1, 'cm'))),
              stat('depth', 'Snow depth', wait(fmtValue(c?.snowDepthCm, 0, 'cm'))),
              stat('wind', 'Wind', wait(fmtValue(c?.windKmh, 0, 'km/h'))),
              stat('ruler', 'Distance', fmtValue(resort.distanceKm, 1, 'km')),
              facts.lifts !== undefined ? stat('lift', 'Lifts', countLabel(facts.lifts, 'lift', 'lifts')) : null,
              facts.runs !== undefined ? stat('mountain', 'Runs', countLabel(facts.runs, 'run', 'runs')) : null,
              facts.country ? stat('pin', 'Country', facts.country.name) : null,
            ),
          ),
        ),
        h(
          'div',
          { className: 'mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-2' },
          goldenDay
            ? h(
                'span',
                { className: 'golden max-w-full whitespace-normal' },
                icon('star', { className: 'h-3.5 w-3.5' }),
                `Golden ski day ${formatDayLabel(goldenDay.date)}`,
              )
            : h('span', { className: 'resort-meta' }, 'Golden ski day: —'),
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
