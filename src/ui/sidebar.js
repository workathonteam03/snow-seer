import { h } from './dom.js';
import { SKIER_LEVELS, SKIER_PROFILES } from '../lib/decision.js';
import { addDaysISO, todayISO, dayChoice, heroTitle } from '../lib/dates.js';
import { FORECAST_DAYS } from '../config.js';
import { GEO_MESSAGES } from '../lib/geolocation.js';
import { RADIUS_STEPS_KM, readRadius } from '../lib/radius.js';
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

  $('radius-select').replaceChildren(
    h('option', { value: '' }, 'Automatic'),
    ...RADIUS_STEPS_KM.map((km) => h('option', { value: String(km) }, `${km} km`)),
  );

  $('compare-button').addEventListener('click', () => handlers.onCompare());
}

export function showSearchRadius(radius) {
  $('radius-select').value = radius ?? '';
}

export function readSearchRadius() {
  return readRadius($('radius-select').value);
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
      className: `place-option mt-2 flex w-full max-w-full items-center gap-2 font-medium${extraClass}`,
      title: 'Load resorts near this place',
      onClick: () => handlers.onPreviewCommit(place),
    },
    icon('arrowRight', { className: 'h-4 w-4 shrink-0 text-accent-ink' }),
    place.label,
  );
}

/** The searched places: one button, or a list to pick from when several match. */
function placeMatches({ query, places }, handlers) {
  if (places.length === 1) return [placeButton(places[0], handlers)];
  return [
    h(
      'p',
      { className: 'mt-2 max-w-full wrap-anywhere t-sm muted' },
      `${places.length} places match "${query}". Pick one:`,
    ),
    h(
      'ul',
      { className: 'space-y-1', 'aria-label': 'Matching places' },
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
        { className: 'mt-2 block t-sm muted' },
        h('span', { className: 'spinner mr-1', 'aria-hidden': 'true' }),
        'Searching…',
      ),
    );
  } else if (state.geocodeError) {
    status.replaceChildren(
      h(
        'span',
        {
          className: 'notice notice--error mt-2 max-w-full wrap-anywhere',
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

  // The count goes into its own span (old fixtures without one use the button), so the icon survives every render.
  const compare = $('compare-button');
  compare.disabled = state.compareIds.length !== 2;
  const compareLabel = compare.querySelector('[data-compare-label]') ?? compare;
  const compareText = `Compare (${state.compareIds.length}/2)`;
  if (compareLabel.textContent !== compareText) compareLabel.textContent = compareText;
}
