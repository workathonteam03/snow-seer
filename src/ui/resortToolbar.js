import { h } from './dom.js';
import { RADIUS_STEPS_KM, radiusView } from '../lib/radius.js';
import { DEFAULT_SORT, SORT_OPTIONS } from '../lib/ranking.js';

const $ = (id) => document.getElementById(id);
const NOTHING_TO_ADD = 'No more resorts at this radius';

const isOn = (button, attribute) => button.getAttribute(attribute) === 'true';

function radiusButton(radiusKm, onRadius) {
  const button = h(
    'button',
    { type: 'button', 'data-radius-km': radiusKm, 'aria-pressed': 'false', 'aria-disabled': 'false' },
    `${radiusKm} km`,
  );
  button.addEventListener('click', () => {
    if (!isOn(button, 'aria-disabled') && !isOn(button, 'aria-pressed')) onRadius(radiusKm);
  });
  return button;
}

/**
 * Build the radius buttons and the sort options and wire them once.
 * `handlers`: onRadius(km, { fromHint }) with the options only from the hint button, onSort(value).
 */
export function initResortToolbar({ onRadius, onSort }) {
  $('radius-control').replaceChildren(...RADIUS_STEPS_KM.map((km) => radiusButton(km, onRadius)));

  const select = $('resort-sort');
  select.replaceChildren(...SORT_OPTIONS.map(({ value, label }) => h('option', { value }, label)));
  select.addEventListener('change', () => onSort(select.value));

  const hintButton = $('radius-hint-button');
  hintButton.addEventListener('click', () => onRadius(Number(hintButton.dataset.hintKm), { fromHint: true }));
}

function setText(el, text) {
  if (el.textContent !== text) el.textContent = text;
}

function renderSteps(steps) {
  for (const { radiusKm, pressed, disabled } of steps) {
    const button = $('radius-control').querySelector(`[data-radius-km="${radiusKm}"]`);
    button.setAttribute('aria-pressed', String(pressed));
    button.setAttribute('aria-disabled', String(disabled));
    if (disabled) button.title = NOTHING_TO_ADD;
    else button.removeAttribute('title');
  }
}

function renderHint(hint) {
  $('radius-hint').hidden = !hint;
  if (!hint) return;
  setText($('radius-hint-text'), hint.text);
  const button = $('radius-hint-button');
  button.hidden = !hint.button;
  if (!hint.button) return;
  button.dataset.hintKm = hint.button.radiusKm;
  setText(button, hint.button.label);
}

/** Update the toolbar and the hint in place: their elements are never replaced, so a focused one keeps the focus. */
export function renderResortToolbar(state) {
  const view = radiusView(state.coverage, {
    requestedKm: state.radius,
    loading: state.loading.resorts || state.loading.weather,
    rowCount: state.rows.length,
  });
  $('resort-toolbar').hidden = view.hidden;
  renderSteps(view.steps);
  renderHint(view.hint);

  const count = $('resort-count');
  count.hidden = !view.countText;
  setText(count, view.countText ?? '');

  const select = $('resort-sort');
  const sort = state.sort ?? DEFAULT_SORT;
  if (select.value !== sort) select.value = sort;
}
