import { h } from './dom.js';
import { icon } from './icons.js';

const KIND = {
  warning: { classes: 'bg-amber-50 text-amber-900 ring-amber-200', icon: 'alertTriangle' },
  info: { classes: 'bg-sky-50 text-sky-900 ring-sky-200', icon: 'info' },
  error: { classes: 'bg-red-50 text-red-900 ring-red-200', icon: 'alertOctagon' },
};

const BANNER = 'flex items-start justify-between gap-3 rounded-2xl px-4 py-3 text-sm ring-1';

/** Dismissible notices plus the weather error with Retry. `handlers`: onDismiss(index), onRetry(). */
export function renderNotices(container, state, handlers) {
  const items = state.notices.map((n, i) => {
    const kind = KIND[n.kind] ?? KIND.info;
    return h(
      'div',
      { className: `${BANNER} ${kind.classes}`, role: 'status' },
      h('span', { className: 'flex items-start gap-2' }, h('span', { className: 'mt-0.5 shrink-0' }, icon(n.kind === 'warning' ? 'alertTriangle' : 'info', { className: 'h-4 w-4' })), n.message),
      h(
        'button',
        { type: 'button', className: 'shrink-0 rounded-full p-1 hover:bg-black/5', 'aria-label': 'Dismiss notice', onClick: () => handlers.onDismiss(i) },
        icon('x', { className: 'h-4 w-4' }),
      ),
    );
  });
  if (state.weatherError) {
    items.push(
      h(
        'div',
        { className: `${BANNER} items-center ${KIND.error.classes}`, role: 'alert' },
        h('span', { className: 'flex items-start gap-2' }, h('span', { className: 'mt-0.5 shrink-0' }, icon(KIND.error.icon, { className: 'h-4 w-4' })), state.weatherError),
        h(
          'button',
          {
            type: 'button',
            className: 'shrink-0 rounded-full bg-red-700 px-4 py-1.5 text-xs font-semibold text-white hover:bg-red-800 disabled:opacity-50',
            disabled: state.loading.resorts || state.loading.weather,
            onClick: () => handlers.onRetry(),
          },
          'Retry',
        ),
      ),
    );
  }
  container.replaceChildren(...items);
}
