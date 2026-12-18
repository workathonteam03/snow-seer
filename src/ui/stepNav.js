import { h } from './dom.js';

// The look of each item (pill, current step) comes from the .stepbar rules in style.css.
// A long resort name stays on one line (truncate) in a 44 px item (leading-[2.75rem]).
const TRUNCATE = 'block max-w-[10rem] truncate leading-[2.75rem] sm:max-w-[16rem]';

const STEPS = [
  { step: 'search', label: 'Search', key: 'search' },
  { step: 'resorts', label: 'Resorts', key: 'resorts' },
  { step: 'resort', label: 'Resort', key: 'resort' },
];

/**
 * Step bar for the flow: Search and Resorts always, the Resort item only on the Resort step.
 * `container` is the `#step-bar` element (the wrapper holding `#step-nav` and `#search-summary`).
 * Rebuilds the `<ol>` items of `#step-nav` on every call, so it works whatever the static HTML had.
 * `hrefs` is `{ search, resorts, resort|null }`; a null `resort` renders the Resort item (Resort step only) as a plain span.
 * The bar is shown only on the Resorts and Resort steps: it is hidden on the search step and on the
 * pages (Legal notice, Privacy, What's new), whose own Back link replaces it.
 */
export function renderStepNav(container, state, hrefs) {
  const nav =
    container.querySelector('#step-nav') ??
    container.appendChild(h('nav', { id: 'step-nav', className: 'stepbar', 'aria-label': 'Steps' }));
  const list = nav.querySelector('ol') ?? nav.appendChild(h('ol'));

  const resortName = state.rows?.find((r) => r.resort.id === state.selectedResortId)?.resort.name;

  list.replaceChildren(
    ...STEPS.filter(({ step }) => step !== 'resort' || state.step === 'resort').map(({ step, label, key }) => {
      const href = hrefs?.[key] ?? null;
      const current = state.step === step ? 'step' : undefined;
      const named = key === 'resort' && state.selectedResortId != null && resortName ? resortName : null;
      const className = named ? TRUNCATE : undefined;
      const item = href
        ? h('a', { href, className, 'aria-current': current, title: named }, named ?? label)
        : h('span', { className, 'aria-current': current, title: named }, named ?? label);
      return h('li', {}, item);
    }),
  );

  container.hidden = !(state.step === 'resorts' || state.step === 'resort');
}
