import { h } from './dom.js';
import { describeResort } from '../lib/resortProfile.js';

const ATTRIBUTION = 'Profile data: OpenStreetMap contributors via OpenSkiMap (ODbL).';

function factList(facts) {
  if (facts.length === 0) return null;
  return h(
    'dl',
    { className: 'mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm' },
    facts.flatMap(({ label, value }) => [
      h('dt', { className: 'font-semibold text-slate-600' }, label),
      h('dd', { className: 'text-navy-900' }, value),
    ]),
  );
}

/** "About <resort>" card for the selected resort: loading, profile sentences + facts, or error + facts. */
export function renderResortProfile(container, state) {
  const row = state.rows?.find((r) => r.resort.id === state.selectedResortId);
  if (!row) {
    container.hidden = true;
    container.replaceChildren();
    return;
  }
  const { resort } = row;
  const profile = state.profile?.resortId === resort.id ? state.profile : { status: 'loading', data: null };

  const body = [];
  if (profile.status === 'ready') {
    const { sentences, facts } = describeResort(resort, profile.data);
    body.push(...sentences.map((s) => h('p', { className: 'text-sm text-navy-900' }, s)), factList(facts));
  } else if (profile.status === 'error') {
    body.push(
      h('p', { className: 'text-sm text-slate-600' }, 'Could not load the resort profile.'),
      factList(describeResort(resort, null).facts),
    );
  } else {
    body.push(
      h(
        'p',
        { className: 'text-sm text-slate-600' },
        h('span', { className: 'spinner mr-2', 'aria-hidden': 'true' }),
        'Loading resort profile…',
      ),
    );
  }

  container.hidden = false;
  container.replaceChildren(
    h(
      'div',
      { className: 'rounded-3xl bg-white p-5 shadow-sm ring-1 ring-slate-200' },
      h('h2', { id: 'profile-title', className: 'mb-2 text-lg font-bold text-navy-900' }, `About ${resort.name}`),
      body,
      h('p', { className: 'mt-3 text-xs text-slate-500' }, ATTRIBUTION),
    ),
  );
}
