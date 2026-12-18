import { h } from './dom.js';
import { icon } from './icons.js';

/** Shown wherever results would be while there is no location (there is no default location). */
export const EMPTY_LOCATION_MESSAGE = 'Enter a city or use your location to see ski conditions.';
export const EMPTY_LIST_MESSAGE = 'Enter a city or use your location to see resorts nearby.';

/**
 * Decision-card panel for "no location yet". Keeps `#decision-title` (STEP_FOCUS.resort targets it).
 * `locating`: a position request is pending, so the text reads "Finding your location…".
 */
export function emptyLocationPanel({ onFocusLocation, locating = false } = {}) {
  return h(
    'div',
    { className: 'card' },
    h('h2', { id: 'decision-title', tabindex: '-1', className: 'card-title mb-1' }, 'Your ski day'),
    locating
      ? h(
          'p',
          { className: 't-sm muted' },
          h('span', { className: 'spinner mr-2', 'aria-hidden': 'true' }),
          'Finding your location…',
        )
      : h('p', { className: 't-sm muted' }, EMPTY_LOCATION_MESSAGE),
    h(
      'button',
      {
        type: 'button',
        className: 'btn btn--dark mt-3',
        onClick: () => onFocusLocation?.(),
      },
      icon('pin', { className: 'h-4 w-4' }),
      'Type a city',
    ),
  );
}
