import { h } from './dom.js';
import { icon } from './icons.js';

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

/** Severe weather alert panel. Hidden when there are no alerts. */
export function renderAlerts(container, alerts) {
  container.replaceChildren();
  if (!alerts || alerts.length === 0) {
    container.hidden = true;
    return;
  }
  container.hidden = false;
  const dangerCount = alerts.filter((a) => a.level === 'danger').length;
  const panel = h(
    'div',
    { role: 'alert', className: 'card' },
    h(
      'h2',
      { className: 'card-title mb-3 flex items-center gap-2 text-nogo-ink' },
      icon('alertOctagon'),
      `Severe weather alerts (${alerts.length}${dangerCount ? `, ${dangerCount} danger` : ''})`,
    ),
    h(
      'ul',
      { className: 'space-y-2 text-sm' },
      ...alerts.map((a) => {
        const lv = LEVEL[a.level] ?? LEVEL.warning;
        return h(
          'li',
          { className: `${lv.banner} px-3 py-2.5` },
          h('span', { className: 'mt-0.5 shrink-0' }, icon(lv.icon)),
          h(
            'div',
            { className: 'min-w-0' },
            h(
              'p',
              { className: 'flex flex-wrap items-center gap-2 font-semibold' },
              h('span', { className: lv.pill }, lv.word),
              `${a.resortName}: ${a.title}`,
            ),
            h('p', { className: 'mt-0.5' }, a.message),
          ),
        );
      }),
    ),
  );
  container.append(panel);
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
    ...road.alerts.map((a) => {
      const lv = LEVEL[a.level] ?? LEVEL.warning;
      return h(
        'div',
        {
          role: 'alert',
          'data-testid': 'road-alert',
          dataset: { code: a.code },
          className: lv.banner,
        },
        icon(lv.icon, { className: 'icon' }),
        h(
          'div',
          { className: 'alert__body' },
          h('p', { className: 'alert__title' }, h('span', { className: lv.pill }, lv.word), a.title),
          h('p', { className: 'alert__text' }, a.message),
        ),
      );
    }),
  );
}
