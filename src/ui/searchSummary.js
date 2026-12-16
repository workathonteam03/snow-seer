import { h } from './dom.js';
import { formatDayLabel } from '../lib/dates.js';
import { SKIER_PROFILES } from '../lib/decision.js';

/**
 * Compact search summary ("Munich · Thu 17 Dec · Intermediate") with a "Change search" link.
 * Text goes through text nodes only. Empty when `state.location` is null.
 */
export function renderSearchSummary(container, state, { changeHref }) {
  if (!state.location) {
    container.replaceChildren();
    return;
  }
  const parts = [state.location.label];
  if (state.date) parts.push(formatDayLabel(state.date));
  const level = SKIER_PROFILES[state.level]?.label;
  if (level) parts.push(level);

  container.replaceChildren(
    h('span', { className: 'mr-2' }, parts.join(' · ')),
    h('a', { href: changeHref, className: 'font-semibold text-navy-900 underline' }, 'Change search'),
  );
}
