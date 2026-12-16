import { h } from './dom.js';
import { valueOr, LEGAL_FORM_LABEL } from './placeholder.js';

const H3 = 'text-lg font-semibold text-navy-900';
const LINK = 'font-semibold text-navy-700 underline';

const mail = (company) => h('a', { href: `mailto:${company.email}`, className: LINK }, company.email);

const field = (term, ...value) =>
  h('div', { className: 'grid grid-cols-1 gap-1 sm:grid-cols-[14rem_1fr]' }, h('dt', { className: 'font-semibold' }, term), h('dd', {}, ...value));

/**
 * Fills `#legal-content` with the Legal notice. Unknown values (null in COMPANY) render as visible
 * placeholders, never as made-up values. Renders only into an empty container.
 */
export function renderLegalNotice(el, company) {
  if (el.childElementCount > 0) return;
  el.append(
    h('h3', { className: H3 }, 'Service provider'),
    h(
      'dl',
      { className: 'space-y-3' },
      field('Company', company.name),
      field('Legal form', valueOr(company.legalForm, LEGAL_FORM_LABEL)),
      field(
        'Registered address',
        valueOr(company.registeredAddress, 'street address'),
        `, ${company.city}, ${company.country}`,
      ),
      field('UIC/\u0415\u0418\u041A (Bulgarian Commercial Register)', valueOr(company.uic, 'UIC/\u0415\u0418\u041A')),
      field('VAT number', valueOr(company.vatNumber, 'VAT number')),
      field('Managing director', valueOr(company.managingDirector, 'managing director')),
      field('Contact', mail(company)),
    ),
  );
}

const section = (title, ...body) => [h('h3', { className: H3 }, title), ...body];
const list = (...items) => h('ul', { className: 'list-disc space-y-1 pl-5' }, ...items.map((item) => h('li', {}, ...[item].flat())));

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
        'SnowSure: the selected resort\'s name, coordinates and weather, only on the resort step and only when the optional AI explanations are enabled.',
      ),
      h('p', {}, 'OpenSkiMap is only a link; nothing is fetched from it.'),
    ),
    ...section(
      'The address bar',
      h('p', {}, 'Your search (place name, coordinates, date and level) is part of the page address (after the #), so you can share or bookmark it. Anyone you send the link to sees that search.'),
    ),
    ...section('Storage', h('p', {}, 'Snow Seer stores nothing on your device: no localStorage or cookies.')),
    ...section('Tracking', h('p', {}, 'No tracking and no analytics.')),
    ...section('Contact', h('p', {}, 'Questions about your data: ', mail(company), '.')),
  );
}
