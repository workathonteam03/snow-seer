import { h } from './dom.js';
import { icon } from './icons.js';

/** Shown wherever results would be while there is no location (there is no default location). */
export const EMPTY_LOCATION_MESSAGE = 'Enter a city or use your location to see ski conditions.';
export const EMPTY_LIST_MESSAGE = 'Enter a city or use your location to see resorts nearby.';
export const EMPTY_SNOWSURE_MESSAGE = "SnowSure explains a resort's conditions once you pick a location.";

/**
 * Decision-card panel for "no location yet". Keeps `#decision-title` (STEP_FOCUS.resort targets it).
 * `locating`: a position request is pending, so the text reads "Finding your location…".
 */
export function emptyLocationPanel({ onFocusLocation, locating = false } = {}) {
  return h(
    'div',
    { className: 'overflow-hidden rounded-3xl bg-white p-5 shadow-sm ring-1 ring-ice-200' },
    h('h2', { id: 'decision-title', tabindex: '-1', className: 'mb-1 text-lg font-bold text-navy-900' }, 'Your ski day'),
    locating
      ? h('p', { className: 'text-sm text-slate-600' }, h('span', { className: 'spinner mr-2', 'aria-hidden': 'true' }), 'Finding your location…')
      : h('p', { className: 'text-sm text-slate-600' }, EMPTY_LOCATION_MESSAGE),
    h(
      'button',
      {
        type: 'button',
        className: 'mt-3 inline-flex items-center gap-2 rounded-full bg-navy-900 px-4 py-2 text-sm font-semibold text-white hover:bg-navy-800',
        onClick: () => onFocusLocation?.(),
      },
      icon('pin', { className: 'h-4 w-4' }),
      'Type a city',
    ),
  );
}
