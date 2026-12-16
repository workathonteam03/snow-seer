import { h } from './dom.js';

const PILL = 'rounded-full px-3 py-1 aria-[current=step]:bg-navy-900 aria-[current=step]:text-white';
const LINK = `${PILL} hover:bg-ice-100`;

const STEPS = [
  { step: 'search', label: 'Search', key: 'search' },
  { step: 'resorts', label: 'Resorts', key: 'resorts' },
  { step: 'resort', label: 'Resort', key: 'resort' },
];

/**
 * Step bar for the three-step flow.
 * `container` is the `#step-bar` element (the wrapper holding `#step-nav` and `#search-summary`).
 * Rebuilds the `<ol>` items of `#step-nav` on every call, so it works whatever the static HTML had.
 * `hrefs` is `{ search, resorts, resort|null }`; a null `resort` renders the Resort item as a plain span.
 * The bar is shown only on the Resorts and Resort steps: it is hidden on the search step and on the
 * pages (Legal notice, Privacy, What's new), whose own Back link replaces it.
 */
export function renderStepNav(container, state, hrefs) {
  const nav = container.querySelector('#step-nav') ?? container.appendChild(h('nav', { id: 'step-nav', 'aria-label': 'Steps' }));
  const list = nav.querySelector('ol') ?? nav.appendChild(h('ol'));

  list.replaceChildren(
    ...STEPS.map(({ step, label, key }) => {
      const href = hrefs?.[key] ?? null;
      const current = state.step === step ? 'step' : undefined;
      const item = href
        ? h('a', { href, className: LINK, 'aria-current': current }, label)
        : h('span', { className: PILL, 'aria-current': current }, label);
      return h('li', {}, item);
    }),
  );

  container.hidden = !(state.step === 'resorts' || state.step === 'resort');
}
