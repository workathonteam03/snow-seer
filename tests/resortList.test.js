// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { renderResortCards } from '../src/ui/resortList.js';
import { evaluateConditions, scoreConditions } from '../src/lib/decision.js';
import { hasPowderAlarm } from '../src/lib/matchScore.js';
import { rankRows } from '../src/lib/ranking.js';

const day = (over = {}) => ({
  temperatureC: -5,
  snowfallCm: 5,
  windKmh: 10,
  visibilityM: 10000,
  rainMmH: 0,
  snowDepthCm: 80,
  ...over,
});
const makeRow = (id, name, conditions, distanceKm = 10) => ({
  resort: { id, name, distanceKm },
  conditions,
  decision: evaluateConditions(conditions, 'intermediate'),
  score: scoreConditions(conditions, 'intermediate'),
  powderAlarm: hasPowderAlarm(conditions),
  week: [],
  goldenDay: conditions
    ? { date: '2026-12-17', status: 'GO', score: 88, snowfallCm: 8, windKmh: 12, powderAlarm: false }
    : null,
});
const LOADING = { location: false, resorts: false, weather: false, geocode: false };
const rows = () =>
  rankRows([
    makeRow('far', 'Far Peak', day({ windKmh: 55 }), 3),
    makeRow('near', 'Near Hill', day(), 20),
    makeRow('mid', 'Mid Alp', day({ windKmh: 33 }), 8),
  ]);
// A missing location now means "no location yet", so the default state carries one.
const state = (over = {}) => ({
  rows: rows(),
  location: { label: 'X', lat: 0, lon: 0 },
  loading: LOADING,
  compareIds: [],
  selectedResortId: null,
  ...over,
});
const classes = (el) => [...el.classList];

describe('renderResortCards', () => {
  let container;
  let handlers;
  const row = (id) => container.querySelector(`li[data-resort-id="${id}"]`);
  beforeEach(() => {
    document.body.innerHTML = '';
    container = document.createElement('ol');
    document.body.append(container);
    handlers = { resortHref: (id) => '#/resort/' + id, onToggleCompare: vi.fn() };
  });

  it('row structure follows the design order', () => {
    renderResortCards(container, state(), handlers);
    const li = row('near');
    expect(classes(li)).toEqual(['resort-row', 'row-card']);
    expect([...li.children].map((child) => child.className)).toEqual([
      'resort-row__rank',
      'resort-row__name',
      'resort-row__status',
      'resort-row__score',
      'resort-row__stats',
      'resort-row__compare',
    ]);
    expect([...li.querySelector('.resort-row__stats').children].map((s) => classes(s).pop())).toEqual([
      'resort-row__stat--snow',
      'resort-row__stat--wind',
    ]);
  });

  it('keeps the ranked order and one rank number per row', () => {
    renderResortCards(container, state(), handlers);
    const items = [...container.querySelectorAll('li[data-resort-id]')];
    expect(items.map((li) => li.dataset.resortId)).toEqual(['near', 'mid', 'far']);
    items.forEach((li, i) => {
      const rank = li.querySelector('.resort-row__rank');
      expect(rank.textContent).toBe(`Rank ${i + 1}`);
      expect(rank.querySelector('.sr-only').textContent).toBe('Rank ');
    });
    expect(container.querySelectorAll('.resort-row__rank')).toHaveLength(3);
  });

  it('renders no table', () => {
    renderResortCards(container, state(), handlers);
    expect(container.ownerDocument.querySelector('table')).toBeNull();
    expect(container.querySelector('img, svg[preserveAspectRatio]')).toBeNull();
  });

  it('name links to the detail page and has no button', () => {
    renderResortCards(container, state(), handlers);
    const link = row('mid').querySelector('a.resort-row__title');
    expect(link.textContent).toBe('Mid Alp');
    expect(link.getAttribute('href')).toBe('#/resort/mid');
    expect(link.parentElement.className).toBe('resort-row__line');
    expect([...container.querySelectorAll('button')].some((b) => b.textContent === 'Mid Alp')).toBe(false);
  });

  it('shows the original name and then the distance under the name, only when set', () => {
    const withOriginal = makeRow('u', 'Uyazy-Tau', day());
    withOriginal.resort.originalName = 'Уязы-Тау';
    renderResortCards(container, state({ rows: [withOriginal, makeRow('n', 'Nordkette', day(), 12.34)] }), handlers);
    const lines = (id) =>
      [...row(id).querySelectorAll('.resort-row__name > p')].map((p) => [p.className, p.textContent]);
    expect(lines('u')).toEqual([
      ['resort-row__orig', 'Уязы-Тау'],
      ['resort-row__dist', '10.0 km, straight line'],
      ['resort-row__golden', 'Golden ski day Thu 17 Dec'],
    ]);
    expect(lines('n').map(([cls]) => cls)).toEqual(['resort-row__dist', 'resort-row__golden']);
    expect(lines('n')[0][1]).toBe('12.3 km, straight line');
  });

  it('leaves the distance line out when the distance is unknown', () => {
    const unknown = makeRow('x', 'Xylo', day());
    unknown.resort.distanceKm = Number.NaN;
    renderResortCards(container, state({ rows: [unknown] }), handlers);
    expect(container.querySelector('.resort-row__dist')).toBeNull();
  });

  it('renders names as text, not HTML', () => {
    const r = makeRow('x', '<img src=x onerror=alert(1)>', day());
    r.resort.originalName = '<b>bold</b>';
    renderResortCards(container, state({ rows: [r] }), handlers);
    expect(container.querySelector('img, b')).toBeNull();
    expect(container.textContent).toContain('<img src=x onerror=alert(1)>');
    expect(container.textContent).toContain('<b>bold</b>');
  });

  it('shows the powder alarm pill beside the name above 15 cm only, and never while the weather loads', () => {
    const list = state({
      rows: [makeRow('p', 'Powder Bowl', day({ snowfallCm: 15.1 })), makeRow('q', 'Fifteen', day({ snowfallCm: 15 }))],
    });
    renderResortCards(container, list, handlers);
    const badges = container.querySelectorAll('[data-testid="powder-alarm"]');
    expect(badges).toHaveLength(1);
    expect(badges[0].parentElement.className).toBe('resort-row__line');
    expect(badges[0].closest('li').dataset.resortId).toBe('p');
    expect(badges[0].textContent).toContain('POWDER ALARM');
    expect(badges[0].classList.contains('whitespace-normal')).toBe(false);
    renderResortCards(container, { ...list, loading: { ...LOADING, weather: true } }, handlers);
    expect(container.querySelector('[data-testid="powder-alarm"]')).toBeNull();
  });

  it('puts the golden ski day marker under the distance, or says there is none', () => {
    const none = { ...makeRow('n', 'None', day()), goldenDay: null };
    renderResortCards(container, state({ rows: [makeRow('g', 'Golden', day()), none] }), handlers);
    const marker = row('g').querySelector('.resort-row__dist + .resort-row__golden .golden');
    expect(marker.textContent).toBe('Golden ski day Thu 17 Dec');
    expect(marker.querySelector('svg')).not.toBeNull();
    expect(row('n').querySelector('.golden')).toBeNull();
    expect(row('n').querySelector('.resort-row__golden').textContent).toBe('Golden ski day: —');
  });

  it('shows the status pill and the score ring', () => {
    renderResortCards(container, state(), handlers);
    const near = row('near');
    expect(near.querySelector('.resort-row__status > .status--go').textContent).toBe('GO');
    expect(near.querySelector('.resort-row__score > .score-ring[role="img"]').getAttribute('aria-label')).toMatch(
      /^GO, score \d+ out of 100$/,
    );
    expect(row('far').querySelector('.resort-row__status').textContent).toBe('NO-GO');
  });

  it('shows an UNKNOWN pill and a "No data" ring for a row without conditions', () => {
    renderResortCards(container, state({ rows: [makeRow('u', 'Unknown', undefined)] }), handlers);
    const li = row('u');
    expect(li.querySelector('.resort-row__status > .status--unknown')).not.toBeNull();
    expect(li.querySelector('.resort-row__score [role="img"]').getAttribute('aria-label')).toBe('No data');
  });

  it('shows fresh snow and wind with screen-reader labels', () => {
    renderResortCards(container, state(), handlers);
    const snow = row('near').querySelector('.resort-row__stat--snow');
    const wind = row('near').querySelector('.resort-row__stat--wind');
    expect(snow.textContent).toBe('Fresh snow: 5.0 cm');
    expect(snow.querySelector('.sr-only').textContent).toBe('Fresh snow: ');
    expect(snow.querySelector('svg.icon')).not.toBeNull();
    expect(wind.textContent).toBe('Wind: 10 km/h');
    expect(wind.querySelector('.sr-only').textContent).toBe('Wind: ');
  });

  it('shows "…" for the weather values while the weather loads, and no pill or ring', () => {
    renderResortCards(container, state({ loading: { ...LOADING, weather: true } }), handlers);
    const li = row('near');
    expect(li.querySelector('.resort-row__stat--snow').textContent).toBe('Fresh snow: …');
    expect(li.querySelector('.resort-row__stat--wind').textContent).toBe('Wind: …');
    expect(li.querySelector('.resort-row__status').childNodes).toHaveLength(0);
    expect(li.querySelector('.resort-row__score .spinner').getAttribute('aria-label')).toBe('Loading weather');
    expect(li.querySelector('.score-ring')).toBeNull();
    expect(li.textContent).toContain('20.0 km, straight line');
  });

  it('shows a recorded 0 as 0 and an unknown value as a dash', () => {
    const calm = makeRow('c', 'Calm', day({ snowfallCm: 0, windKmh: 0 }));
    const blind = makeRow('b', 'Blind', day({ snowfallCm: undefined, windKmh: undefined }));
    renderResortCards(container, state({ rows: [calm, blind] }), handlers);
    expect(row('c').querySelector('.resort-row__stat--snow').textContent).toBe('Fresh snow: 0.0 cm');
    expect(row('c').querySelector('.resort-row__stat--wind').textContent).toBe('Wind: 0 km/h');
    expect(row('b').querySelector('.resort-row__stat--snow').textContent).toBe('Fresh snow: —');
    expect(row('b').querySelector('.resort-row__stat--wind').textContent).toBe('Wind: —');
  });

  it('does not show snow depth, temperature or country', () => {
    const r = makeRow('a', 'Alpha', day());
    r.resort = { ...r.resort, source: 'openskimap', country: 'AT', lifts: 3, runs: 4 };
    renderResortCards(container, state({ rows: [r] }), handlers);
    for (const word of ['Snow depth', 'Temp', 'Austria', '°C', '80 cm'])
      expect(container.textContent).not.toContain(word);
  });

  it('has the compare checkbox in a label.check inside the compare cell', () => {
    renderResortCards(container, state(), handlers);
    const cell = row('near').querySelector('.resort-row__compare');
    const label = cell.querySelector(':scope > label.check');
    expect(label.textContent).toBe('Compare');
    const box = label.querySelector('input[type="checkbox"]');
    expect(box.getAttribute('aria-label')).toBe('Compare Near Hill');
    expect(box.parentElement).toBe(label);
  });

  it('toggles compare by id after ranking, once, without navigating', () => {
    window.location.hash = '';
    renderResortCards(container, state(), handlers);
    container.querySelector('input[aria-label="Compare Far Peak"]').click();
    expect(handlers.onToggleCompare).toHaveBeenCalledTimes(1);
    expect(handlers.onToggleCompare).toHaveBeenCalledWith('far');
    row('mid').querySelector('label.check').click();
    expect(handlers.onToggleCompare).toHaveBeenCalledTimes(2);
    expect(handlers.onToggleCompare).toHaveBeenLastCalledWith('mid');
    expect(window.location.hash).toBe('');
  });

  it('disables the unchecked boxes when two are chosen', () => {
    renderResortCards(container, state({ compareIds: ['near', 'far'] }), handlers);
    expect(container.querySelector('input[aria-label="Compare Near Hill"]').checked).toBe(true);
    expect(container.querySelector('input[aria-label="Compare Far Peak"]').disabled).toBe(false);
    expect(container.querySelector('input[aria-label="Compare Mid Alp"]').disabled).toBe(true);
  });

  it('marks the selected row with aria-current and a plain class list', () => {
    renderResortCards(container, state({ selectedResortId: 'mid' }), handlers);
    expect(row('mid').getAttribute('aria-current')).toBe('true');
    expect(container.querySelectorAll('[aria-current]')).toHaveLength(1);
    // The selected look comes from the [aria-current] rule in style.css, not from a colour class.
    for (const li of container.querySelectorAll('li')) expect(li.className).toBe('resort-row row-card');
  });

  it('shows the loading and the empty copy', () => {
    renderResortCards(container, state({ rows: [], loading: { ...LOADING, resorts: true } }), handlers);
    expect(container.textContent).toContain('Finding ski resorts nearby…');
    expect(container.querySelector('li.row-card .spinner')).not.toBeNull();
    expect(container.querySelector('.resort-row')).toBeNull();
    renderResortCards(container, state({ rows: [] }), handlers);
    expect(container.textContent).toContain('No resorts loaded yet.');
    renderResortCards(container, state({ rows: [], location: null }), handlers);
    expect(container.textContent).toContain('Enter a city or use your location to see resorts nearby.');
  });
});

describe('OpenSkiMap link and resort facts', () => {
  const ID = '0018ac9167d2eb926dddd7c3e295025348af7ef3';
  const withResort = (over) => {
    const r = makeRow('near', 'Near Hill', day(), 20);
    r.resort = {
      ...r.resort,
      source: 'openskimap',
      id: ID,
      lat: 47,
      lon: 11,
      country: 'AT',
      lifts: 12,
      runs: 34,
      ...over,
    };
    return r;
  };
  const osmRow = () => {
    const r = makeRow('osm-way-1', 'Osm Hill', day(), 5);
    r.resort = { ...r.resort, source: 'osm', lat: 47.5, lon: 11.5 };
    return r;
  };
  let container;
  const handlers = { resortHref: (id) => '#/resort/' + id, onToggleCompare: vi.fn() };
  const sizeLine = () => container.querySelector('[data-testid="resort-size"]');
  beforeEach(() => {
    document.body.innerHTML = '';
    container = document.createElement('ol');
    document.body.append(container);
    handlers.onToggleCompare.mockClear();
  });

  it('puts an OpenSkiMap link beside (not inside) the name link', () => {
    renderResortCards(container, state({ rows: [withResort()] }), handlers);
    const link = container.querySelector('a[data-testid="openskimap-link"]');
    expect(link.getAttribute('href')).toBe(`https://openskimap.org/?obj=${ID}`);
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toBe('noopener noreferrer');
    expect(link.getAttribute('aria-label')).toBe('View Near Hill on OpenSkiMap (opens in a new tab)');
    expect(link.dataset.linkKind).toBe('area');
    expect(link.closest('button')).toBeNull();
    const name = container.querySelector('a.resort-row__title');
    expect(name.getAttribute('href')).toBe(`#/resort/${ID}`);
    expect(name.contains(link)).toBe(false);
    expect(link.parentElement).toBe(name.parentElement);
  });

  it('gives an Overpass row a map link, and no link when there is no usable URL', () => {
    renderResortCards(container, state({ rows: [osmRow()] }), handlers);
    const link = container.querySelector('a[data-testid="openskimap-link"]');
    expect(link.dataset.linkKind).toBe('map');
    expect(link.getAttribute('href')).toBe('https://openskimap.org/#13/47.5/11.5');
    renderResortCards(container, state(), handlers);
    expect(container.querySelector('a[data-testid="openskimap-link"]')).toBeNull();
  });

  it('shows lifts and runs in one stat and keeps a zero', () => {
    renderResortCards(container, state({ rows: [withResort()] }), handlers);
    expect(sizeLine().textContent).toBe('12 lifts · 34 runs');
    expect(sizeLine().classList.contains('resort-row__stat--lifts')).toBe(true);
    expect(sizeLine().querySelector('svg.icon')).not.toBeNull();
    expect(sizeLine().closest('.resort-row__stats')).not.toBeNull();
    renderResortCards(container, state({ rows: [withResort({ lifts: 0 })] }), handlers);
    expect(sizeLine().textContent).toBe('0 lifts · 34 runs');
  });

  it('leaves the lifts and runs out for an Overpass row and for unknown counts', () => {
    renderResortCards(container, state({ rows: [osmRow()] }), handlers);
    expect(sizeLine()).toBeNull();
    for (const w of ['lifts', 'runs', 'Lifts', 'Runs', 'undefined']) expect(container.textContent).not.toContain(w);
    renderResortCards(container, state({ rows: [withResort({ lifts: undefined, runs: undefined })] }), handlers);
    expect(sizeLine()).toBeNull();
  });

  it('shows only the known count', () => {
    renderResortCards(container, state({ rows: [withResort({ runs: undefined })] }), handlers);
    expect(sizeLine().textContent).toBe('12 lifts');
  });

  it('shows the lifts and runs while the weather loads', () => {
    renderResortCards(container, state({ rows: [withResort()], loading: { ...LOADING, weather: true } }), handlers);
    expect(sizeLine().textContent).toBe('12 lifts · 34 runs');
  });
});

describe('whole row opens the resort', () => {
  const handlers = { resortHref: (id) => '#/resort/' + id, onToggleCompare: vi.fn() };
  const withMap = () => {
    const r = makeRow('near', 'Near Hill', day(), 20);
    r.resort = { ...r.resort, lat: 47, lon: 11 };
    return r;
  };
  let container;
  beforeEach(() => {
    document.body.innerHTML = '';
    container = document.createElement('ol');
    document.body.append(container);
    window.location.hash = '';
    renderResortCards(container, state({ rows: [withMap()] }), handlers);
  });

  it('navigates when a non-interactive area of the row is clicked', () => {
    container.querySelector('p.resort-row__dist').click();
    expect(window.location.hash).toBe('#/resort/near');
  });

  it('does not navigate for the checkbox, its label, the OpenSkiMap link or the name', () => {
    const targets = [
      container.querySelector('input[type=checkbox]'),
      container.querySelector('label'),
      container.querySelector('a[data-testid="openskimap-link"]'),
      container.querySelector('a.resort-row__title'),
    ];
    for (const el of targets) {
      el.addEventListener('click', (e) => e.preventDefault());
      el.click();
      expect(window.location.hash).toBe('');
    }
  });

  it('ignores a click that ends a text selection', () => {
    const spy = vi.spyOn(window, 'getSelection').mockReturnValue({ toString: () => 'Near' });
    container.querySelector('p.resort-row__dist').click();
    spy.mockRestore();
    expect(window.location.hash).toBe('');
  });
});
