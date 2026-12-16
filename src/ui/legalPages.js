import { h } from './dom.js';

const H3 = 'text-lg font-semibold text-navy-900';
const LINK = 'font-semibold text-navy-700 underline';

const mail = (company) => h('a', { href: `mailto:${company.email}`, className: LINK }, company.email);

const field = (term, ...value) =>
  h(
    'div',
    { className: 'grid grid-cols-1 gap-1 sm:grid-cols-[14rem_1fr]' },
    h('dt', { className: 'font-semibold' }, term),
    h('dd', {}, ...value),
  );

/**
 * Fills `#legal-content` with the Legal notice. Unknown values (null in COMPANY) are not shown at all:
 * no row, no label, no placeholder, never a made-up value. Renders only into an empty container.
 */
export function renderLegalNotice(el, company) {
  if (el.childElementCount > 0) return;
  const rows = [
    company.legalForm && field('Legal form', company.legalForm),
    company.registeredAddress &&
      field('Registered address', company.registeredAddress, `, ${company.city}, ${company.country}`),
    company.uic && field('UIC/\u0415\u0418\u041A (Bulgarian Commercial Register)', company.uic),
    company.vatNumber && field('VAT number', company.vatNumber),
    company.managingDirector && field('Managing director', company.managingDirector),
  ].filter(Boolean);
  el.append(
    h('h3', { className: H3 }, 'Service provider'),
    h(
      'p',
      {},
      `Snow Seer is a project by the team ${company.name}, ${company.city}, ${company.country}. Contact: `,
      mail(company),
      '.',
    ),
  );
  if (!company.uic) {
    el.append(
      h(
        'p',
        {},
        `${company.name} is not yet a registered company. Company details will be added here once it is registered.`,
      ),
    );
  }
  if (rows.length > 0) el.append(h('dl', { className: 'space-y-3' }, ...rows));
}

const section = (title, ...body) => [h('h3', { className: H3 }, title), ...body];
const list = (...items) =>
  h('ul', { className: 'list-disc space-y-1 pl-5' }, ...items.map((item) => h('li', {}, ...[item].flat())));

/**
 * Fills `#privacy-content` with what Snow Seer does with data: location, the services that receive
 * data, the URL, storage and tracking. Renders only into an empty container.
 */
export function renderPrivacy(el, { company }) {
  if (el.childElementCount > 0) return;
  el.append(
    ...section(
      'Your location',
      h(
        'p',
        {},
        'Snow Seer reads your device location only after you click "Use my location". On a later visit it uses your location automatically only if you already granted your browser the location permission earlier. You can withdraw that permission in your browser\'s site settings at any time.',
      ),
    ),
    ...section(
      'Where data goes',
      h('p', {}, 'Snow Seer runs in your browser and has no server of its own. It sends data only to these services:'),
      list(
        'Open-Meteo: the coordinates of the resorts for the forecasts, and the place name you type for the search.',
        'Overpass (OpenStreetMap mirrors): the search coordinates, only as a fallback when the bundled resort list cannot be loaded.',
        'Nominatim (OpenStreetMap): your device\'s coordinates, only when you use "Use my location" (or on startup when you already granted the location permission), to name the nearest town.',
      ),
      h(
        'p',
        {},
        "OpenSkiMap, the Google Maps directions and the resort websites are only links; nothing is fetched from them. The directions link sends Google only the resort's position, never your location or your search. A resort website link opens that resort's own site.",
      ),
    ),
    ...section(
      'The address bar',
      h(
        'p',
        {},
        'Your search (place name, coordinates, date and level) is part of the page address (after the #), so you can share or bookmark it. Anyone you send the link to sees that search.',
      ),
    ),
    ...section('Storage', h('p', {}, 'Snow Seer stores nothing on your device: no localStorage or cookies.')),
    ...section('Tracking', h('p', {}, 'No tracking and no analytics.')),
    ...section('Contact', h('p', {}, 'Questions about your data: ', mail(company), '.')),
  );
}
