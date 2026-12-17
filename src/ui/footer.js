import { h } from './dom.js';
import { formatVersion } from '../lib/buildInfo.js';
import { SAFETY_DISCLAIMER } from '../config.js';

const COPY = '\u00A9';
const LINK = 'link';
const HEADING = 'mb-2 t-xs caps font-semibold muted';
// Links that sit outside a list item are 44 px targets too (list-item links get it from .site-footer li .link).
const LOOSE_LINK = `${LINK} inline-flex min-h-11 items-center`;

const external = (href, text) => h('a', { href, rel: 'noopener', className: LINK }, text);
const route = (key, text, props = {}) =>
  h('a', { href: '#/', 'data-footer-link': key, className: LINK, ...props }, text);

function companyColumn(company) {
  const name = company.legalForm ? `${company.name} ${company.legalForm}` : company.name;
  return h(
    'div',
    { className: 'space-y-2' },
    h('p', { className: 'font-semibold' }, name),
    h('p', {}, `${company.city}, ${company.country}`),
    h('p', {}, 'Contact: ', h('a', { href: `mailto:${company.email}`, className: LOOSE_LINK }, company.email)),
  );
}

function legalColumn() {
  return h(
    'div',
    { className: 'space-y-3' },
    h(
      'ul',
      { 'aria-label': 'Legal', className: 'flex flex-wrap gap-x-4 gap-y-1' },
      h('li', {}, route('legal', 'Legal notice')),
      h('li', {}, route('privacy', 'Privacy')),
    ),
    h('p', {}, SAFETY_DISCLAIMER),
  );
}

function sourcesColumn(urls) {
  return h(
    'div',
    {},
    h('p', { className: HEADING }, 'Data sources'),
    h(
      'ul',
      { 'aria-label': 'Data sources', className: 'space-y-1' },
      h(
        'li',
        {},
        `${COPY} `,
        external(urls.osmCopyright, 'OpenStreetMap contributors'),
        ', ODbL, via ',
        external(urls.openSkiMap, 'OpenSkiMap'),
      ),
      h(
        'li',
        {},
        'Weather data by ',
        external(urls.openMeteo, 'Open-Meteo.com'),
        ' (',
        external(urls.ccBy40, 'CC BY 4.0'),
        ')',
      ),
    ),
  );
}

/**
 * Builds the company footer once inside `footerEl` (the static `#data-licence` fallback is
 * replaced). A second call is a no-op, so focus inside the footer is never lost to a rebuild;
 * `updateFooterLinks` changes only the route hrefs afterwards.
 */
export function mountFooter(footerEl, { company, build, year, urls }) {
  if (footerEl.dataset.mounted === 'true') return;
  const version = formatVersion(build);
  footerEl.replaceChildren(
    h(
      'div',
      { className: 'mx-auto max-w-7xl space-y-6 px-4' },
      h(
        'div',
        { className: 'grid grid-cols-1 gap-6 md:grid-cols-3' },
        companyColumn(company),
        legalColumn(),
        sourcesColumn(urls),
      ),
      h(
        'div',
        { className: 'flex flex-wrap items-center justify-between gap-2 border-t border-line pt-4 text-xs' },
        h('p', {}, `${COPY} ${year} ${company.name}`),
        route('changelog', version, {
          id: 'footer-version',
          className: LOOSE_LINK,
          'aria-label': `Version ${version} \u2013 what's new`,
        }),
      ),
    ),
  );
  footerEl.dataset.mounted = 'true';
}

/** Sets the hrefs of the Legal notice, Privacy and version links; never replaces a node. */
export function updateFooterLinks(footerEl, hrefs) {
  for (const key of ['legal', 'privacy', 'changelog']) {
    const link = footerEl.querySelector(`[data-footer-link="${key}"]`);
    if (link && hrefs[key] && link.getAttribute('href') !== hrefs[key]) link.setAttribute('href', hrefs[key]);
  }
}
