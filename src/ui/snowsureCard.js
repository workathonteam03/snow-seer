import { h } from './dom.js';
import { icon } from './icons.js';
import { mountMarkdown } from './markdown.js';
import { EMPTY_SNOWSURE_MESSAGE } from './emptyState.js';

const PILL = {
  snowsure: 'bg-sky-100 text-sky-900 ring-sky-300',
  mock: 'bg-slate-100 text-slate-700 ring-slate-300',
};

function header(pill) {
  return h(
    'div',
    { className: 'mb-3 flex flex-wrap items-start justify-between gap-2' },
    h(
      'div',
      {},
      h('p', { className: 'text-xs font-semibold uppercase tracking-wider text-sky-800' }, 'AI explanation'),
      h(
        'h2',
        { className: 'mt-0.5 flex items-center gap-2 text-lg font-bold text-navy-900' },
        h('span', { className: 'flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-ice-100 to-sky-100 text-navy-800' }, icon('sparkles', { className: 'h-4 w-4' })),
        'Ask SnowSure',
      ),
    ),
    pill,
  );
}

/** "Ask SnowSure" card: spinner, then the source pill, the note and the sanitized markdown. */
export function renderSnowsureCard(container, state) {
  const inner = h('div', { className: 'rounded-[calc(1.5rem-2px)] bg-white p-5' });
  const frame = h('div', { className: 'rounded-3xl bg-gradient-to-br from-ice-200 via-sky-200 to-ice-100 p-0.5 shadow-sm' }, inner);

  if (state.loading.snowsure) {
    inner.append(header(null), h('p', { className: 'text-sm text-slate-600' }, h('span', { className: 'spinner mr-2', 'aria-hidden': 'true' }), 'Asking SnowSure…'));
  } else if (!state.snowsure) {
    const text = state.location == null ? EMPTY_SNOWSURE_MESSAGE : 'Select a resort to get an explanation of the snow conditions.';
    inner.append(header(null), h('p', { className: 'text-sm text-slate-600' }, text));
  } else {
    const { source, note, markdown } = state.snowsure;
    const body = h('div', { className: 'prose-lite text-sm text-navy-900' });
    mountMarkdown(body, markdown);
    inner.append(
      header(h('span', { className: `rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ${PILL[source] ?? PILL.mock}` }, source === 'snowsure' ? 'SnowSure AI' : 'Local mock engine')),
      h('p', { className: 'mb-3 text-xs text-slate-600' }, note),
      body,
    );
  }
  container.replaceChildren(frame);
}
