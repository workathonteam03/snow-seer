import { h } from './dom.js';
import { icon } from './icons.js';
import { countLabel } from '../lib/resortFacts.js';

const ALERTS_SHOWN = 3;

// Level styles: colour, icon and a visible level word, so the level never relies on colour alone.
const LEVEL = {
  danger: {
    word: 'Danger',
    icon: 'alertOctagon',
    banner: 'alert alert--danger',
    pill: 'alert__level',
  },
  warning: {
    word: 'Warning',
    icon: 'alertTriangle',
    banner: 'alert alert--warning',
    pill: 'alert__level',
  },
};

/** The level styles, shared with the road-safety banners. */
export const ALERT_LEVEL_STYLES = LEVEL;

/**
 * One design banner: `.alert` box, level icon and word, uppercase title and text. Urgent frame
 * (role="alert"); `extraProps` adds attributes such as `data-testid`. An unknown level shows as a warning.
 */
function alertBanner(level, title, text, extraProps = {}) {
  const lv = LEVEL[level] ?? LEVEL.warning;
  return h(
    'div',
    { role: 'alert', className: lv.banner, ...extraProps },
    icon(lv.icon, { className: 'icon' }),
    h(
      'div',
      { className: 'alert__body' },
      h('p', { className: 'alert__title' }, h('span', { className: lv.pill }, lv.word), title),
      h('p', { className: 'alert__text' }, text),
    ),
  );
}

/** What `renderAlerts` last drew into a container, to skip an identical re-render. */
const drawn = new WeakMap();

/**
 * Severe weather alerts as one banner each; hidden when there are none. The first `ALERTS_SHOWN` are drawn
 * straight into the container, the rest inside one closed disclosure.
 * The banners are role="alert", so an equal list is not drawn again: a render on every state change
 * (each compare tick) would make screen readers announce them over and over.
 */
export function renderAlerts(container, alerts) {
  if (!alerts || alerts.length === 0) {
    drawn.delete(container);
    container.replaceChildren();
    container.hidden = true;
    return;
  }
  const key = JSON.stringify(alerts.map((a) => [a.level, a.resortName, a.title, a.message]));
  if (drawn.get(container) === key && !container.hidden) return;
  drawn.set(container, key);
  container.hidden = false;
  const banners = alerts.map((a) =>
    alertBanner(a.level, `${a.resortName}: ${a.title}`, a.message, { 'data-testid': 'weather-alert' }),
  );
  container.replaceChildren(...banners.slice(0, ALERTS_SHOWN));
  if (banners.length > ALERTS_SHOWN) container.append(moreAlerts(banners.slice(ALERTS_SHOWN)));
}

function moreAlerts(banners) {
  const label = countLabel(banners.length, 'more weather alert', 'more weather alerts');
  return h('details', { className: 'alert-more' }, h('summary', {}, `Show ${label}`), ...banners);
}

/**
 * Road-safety banners for the selected resort and date (black ice, snow chains). Urgent frame:
 * role="alert", the .alert box, the level icon and word, and the uppercase title. Hidden without alerts.
 */
export function renderRoadAlerts(container, road) {
  container.replaceChildren();
  if (!road || !road.alerts || road.alerts.length === 0) {
    container.hidden = true;
    return;
  }
  container.hidden = false;
  container.append(
    ...road.alerts.map((a) =>
      alertBanner(a.level, a.title, a.message, { 'data-testid': 'road-alert', dataset: { code: a.code } }),
    ),
  );
}
