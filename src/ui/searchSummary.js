import { h } from './dom.js';
import { formatDayLabel } from '../lib/dates.js';
import { SKIER_PROFILES } from '../lib/decision.js';

/**
 * Compact search summary ("Munich · Thu 17 Dec · Intermediate") with a "Change search" link.
 * The place keeps its full label and wraps; the day and the level stay whole, so a long label
 * cannot widen a phone screen. Text goes through text nodes only. Empty when `state.location` is null.
 */
export function renderSearchSummary(container, state, { changeHref }) {
  if (!state.location) {
    container.replaceChildren();
    return;
  }
  const parts = [h('span', { className: 'wrap-anywhere' }, state.location.label)];
  if (state.date) parts.push(h('span', { className: 'whitespace-nowrap' }, formatDayLabel(state.date)));
  const level = SKIER_PROFILES[state.level]?.label;
  if (level) parts.push(h('span', { className: 'whitespace-nowrap' }, level));

  container.replaceChildren(
    h('p', { className: 't-sm muted min-w-0' }, ...parts.flatMap((part, i) => (i === 0 ? [part] : [' · ', part]))),
    h(
      'a',
      { href: changeHref, className: 'link t-sm inline-flex min-h-11 items-center px-2 whitespace-nowrap' },
      'Change search',
    ),
  );
}
