import { h } from './dom.js';
import { SKIER_LEVELS, SKIER_PROFILES } from '../lib/decision.js';
import { addDaysISO, todayISO, dayChoice, heroTitle } from '../lib/dates.js';
import { FORECAST_DAYS } from '../config.js';
import { GEO_MESSAGES } from '../lib/geolocation.js';
import { icon } from './icons.js';
import { mountainScene, profileAvatar, snowflakeMark } from './illustrations.js';

const $ = (id) => document.getElementById(id);

/** The date `renderSidebar` last wrote into the "Other date" field. */
let selectedDate = null;

const inWindow = (input) => Boolean(input.value) && input.min <= input.value && input.value <= input.max;

function revertDate(input) {
  if (selectedDate !== null && input.value !== selectedDate) input.value = selectedDate;
}

/**
 * Wire the hero controls once and mount the hero art, brand mark and profile avatar.
 * `handlers`: onInput, onCommit, onGeolocate, onDate, onLevel, onCompare.
 * An empty or out-of-window "Other date" reverts silently to the selected date once the field is left.
 */
export function initSidebar(handlers) {
  $('hero-art').replaceChildren(mountainScene({ variant: 'hero' }));
  $('brand-mark').replaceChildren(snowflakeMark({ className: 'h-10 w-10' }));
  $('profile-avatar').replaceChildren(profileAvatar({ className: 'h-10 w-10' }));

  const input = $('location-input');
  $('location-form').addEventListener('submit', (e) => {
    e.preventDefault();
    handlers.onCommit(input.value);
  });
  input.addEventListener('input', () => handlers.onInput(input.value));
  $('geolocate-button').addEventListener('click', () => handlers.onGeolocate());

  const dateInput = $('date-input');
  dateInput.addEventListener('change', () => {
    if (inWindow(dateInput)) handlers.onDate(dateInput.value);
    // While focused, a typed year passes through out-of-window values: leave them until blur.
    else if (document.activeElement !== dateInput) revertDate(dateInput);
  });
  dateInput.addEventListener('blur', () => {
    if (!inWindow(dateInput)) revertDate(dateInput);
  });
  // Today / Tomorrow read the date at click time (no stale value across midnight); both lie in the window.
  $('day-today').addEventListener('click', () => handlers.onDate(todayISO()));
  $('day-tomorrow').addEventListener('click', () => handlers.onDate(addDaysISO(todayISO(), 1)));

  const select = $('level-select');
  select.replaceChildren(...SKIER_LEVELS.map((level) => h('option', { value: level }, SKIER_PROFILES[level].label)));
  select.addEventListener('change', () => handlers.onLevel(select.value));

  $('compare-button').addEventListener('click', () => handlers.onCompare());
}

/** "Use my location": disabled, busy and a spinner in place of its icon while a position is requested. */
function renderGeolocateButton(button, locating) {
  button.disabled = locating;
  const svg = button.querySelector('svg');
  const spinner = button.querySelector('[data-geo-spinner]');
  if (locating) {
    button.setAttribute('aria-busy', 'true');
    if (svg) svg.setAttribute('hidden', '');
    if (!spinner)
      button.insertBefore(
        h('span', { className: 'spinner', 'aria-hidden': 'true', 'data-geo-spinner': '' }),
        svg ?? button.firstChild,
      );
  } else {
    button.removeAttribute('aria-busy');
    if (svg) svg.removeAttribute('hidden');
    spinner?.remove();
  }
}

/** A button that loads one searched place. */
function placeButton(place, handlers, extraClass = '') {
  return h(
    'button',
    {
      type: 'button',
      className: `on-light flex w-full items-center gap-2 rounded-xl bg-white px-3 py-1.5 text-left font-medium text-navy-900 hover:bg-ice-100${extraClass}`,
      title: 'Load resorts near this place',
      onClick: () => handlers.onPreviewCommit(place),
    },
    icon('arrowRight', { className: 'h-4 w-4 shrink-0 text-navy-700' }),
    place.label,
  );
}

/** The searched places: one button, or a list to pick from when several match. */
function placeMatches({ query, places }, handlers) {
  if (places.length === 1) return [placeButton(places[0], handlers)];
  return [
    h(
      'p',
      { className: 'max-w-full wrap-anywhere text-white/90' },
      `${places.length} places match "${query}". Pick one:`,
    ),
    h(
      'ul',
      { className: 'mt-1 space-y-1', 'aria-label': 'Matching places' },
      places.map((place) => h('li', {}, placeButton(place, handlers, ' wrap-anywhere'))),
    ),
  ];
}

/**
 * Render the sidebar from state. `handlers.onPreviewCommit(place)` loads a searched place, shown as
 * one button or, when several places match, as a list.
 */
export function renderSidebar(_container, state, handlers) {
  const today = todayISO();
  const dateInput = $('date-input');
  dateInput.min = today;
  dateInput.max = addDaysISO(today, FORECAST_DAYS - 1);
  if (dateInput.value !== state.date) dateInput.value = state.date;
  selectedDate = state.date;

  const choice = dayChoice(state.date, today);
  $('day-today').setAttribute('aria-pressed', String(choice === 'today'));
  $('day-tomorrow').setAttribute('aria-pressed', String(choice === 'tomorrow'));
  const title = heroTitle(state.date, today);
  if ($('hero-title').textContent !== title) $('hero-title').textContent = title;

  const select = $('level-select');
  if (select.value !== state.level) select.value = state.level;

  const busy = state.loading.location || state.loading.resorts || state.loading.weather;
  $('search-button').disabled = Boolean(state.loading.geocode);
  renderGeolocateButton($('geolocate-button'), Boolean(state.loading.location));

  // No default location: without one the pill reads "Locating…" only while a position is requested.
  const coords = state.location ? `(${state.location.lat.toFixed(4)}, ${state.location.lon.toFixed(4)})` : '';
  $('current-location').textContent = state.location
    ? `${busy ? 'Loading' : 'Showing'} resorts near ${state.location.label}${state.location.label.endsWith(coords) ? '' : ` ${coords}`}`
    : state.loading.location
      ? 'Locating…'
      : '';

  const hint = state.geoHint ? (GEO_MESSAGES[state.geoHint] ?? '') : '';
  if ($('geolocate-hint').textContent !== hint) $('geolocate-hint').textContent = hint;

  const status = $('location-status');
  if (state.loading.geocode) {
    status.replaceChildren(
      h(
        'span',
        { className: 'text-white/90' },
        h('span', { className: 'spinner mr-1', 'aria-hidden': 'true' }),
        'Searching…',
      ),
    );
  } else if (state.geocodeError) {
    status.replaceChildren(
      h(
        'span',
        {
          className: 'inline-block max-w-full wrap-anywhere rounded-xl bg-red-50 px-3 py-1.5 text-red-800',
          role: 'status',
        },
        state.geocodeError,
      ),
    );
  } else if (state.locationMatches) {
    status.replaceChildren(...placeMatches(state.locationMatches, handlers));
  } else {
    status.replaceChildren();
  }

  const compare = $('compare-button');
  compare.disabled = state.compareIds.length !== 2;
  compare.textContent = `Compare (${state.compareIds.length}/2)`;
}
