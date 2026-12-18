import { h } from './dom.js';
import { icon } from './icons.js';

// Level styles: colour, icon and a visible level word, so the level never relies on colour alone.
const LEVEL = {
  danger: {
    word: 'Danger',
    icon: 'alertOctagon',
    banner: 'bg-red-50 text-red-800 ring-red-200',
    pill: 'bg-red-700 text-white',
  },
  warning: {
    word: 'Warning',
    icon: 'alertTriangle',
    banner: 'bg-amber-50 text-amber-900 ring-amber-200',
    pill: 'bg-amber-200 text-amber-900',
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
    { role: 'alert', className: 'rounded-3xl bg-white p-4 shadow-sm ring-1 ring-red-200' },
    h(
      'h2',
      { className: 'mb-3 flex items-center gap-2 text-base font-bold text-red-800' },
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
          { className: `flex items-start gap-3 rounded-2xl px-3 py-2.5 ring-1 ${lv.banner}` },
          h('span', { className: 'mt-0.5 shrink-0' }, icon(lv.icon)),
          h(
            'div',
            { className: 'min-w-0' },
            h(
              'p',
              { className: 'flex flex-wrap items-center gap-2 font-semibold' },
              h(
                'span',
                { className: `rounded-full px-2 py-0.5 text-xs font-bold uppercase tracking-wide ${lv.pill}` },
                lv.word,
              ),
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
 * role="alert", ring-2, the level icon and word, and the uppercase title. Hidden without alerts.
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
          className: `flex items-start gap-3 rounded-3xl px-4 py-3 shadow-sm ring-2 ${lv.banner}`,
        },
        h('span', { className: 'mt-0.5 shrink-0' }, icon(lv.icon, { className: 'h-6 w-6' })),
        h(
          'div',
          { className: 'min-w-0' },
          h(
            'p',
            { className: 'flex flex-wrap items-center gap-2 text-base font-extrabold uppercase tracking-wide' },
            h(
              'span',
              { className: `rounded-full px-2 py-0.5 text-xs font-bold uppercase tracking-wide ${lv.pill}` },
              lv.word,
            ),
            a.title,
          ),
          h('p', { className: 'mt-0.5 text-sm' }, a.message),
        ),
      );
    }),
  );
}
