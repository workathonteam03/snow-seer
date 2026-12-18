// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { renderResortCards } from '../src/ui/resortList.js';
import { renderTable } from '../src/ui/table.js';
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

describe('renderResortCards', () => {
  let container;
  let handlers;
  beforeEach(() => {
    document.body.innerHTML = '';
    container = document.createElement('ol');
    document.body.append(container);
    handlers = { resortHref: (id) => '#/resort/' + id, onToggleCompare: vi.fn() };
  });

  it('shows the snow depth chip on each card, … while loading', () => {
    renderResortCards(container, state(), handlers);
    expect(container.querySelector('li').textContent).toContain('Snow depth: 80 cm');
    renderResortCards(container, state({ loading: { ...LOADING, weather: true } }), handlers);
    expect(container.querySelector('li').textContent).toContain('Snow depth: …');
  });

  it('numbers the cards in the given (ranked) order', () => {
    renderResortCards(container, state(), handlers);
    const items = [...container.querySelectorAll('li[data-resort-id]')];
    expect(items.map((li) => li.dataset.resortId)).toEqual(['near', 'mid', 'far']);
    items.forEach((li, i) => {
      const rank = li.querySelector('[aria-label^="Rank"]');
      expect(rank.textContent).toBe(String(i + 1));
      expect(rank.getAttribute('aria-label')).toBe(`Rank ${i + 1}`);
    });
  });

  it('shows the thumb, ring, pill with status text and stats', () => {
    renderResortCards(container, state(), handlers);
    const li = container.querySelector('li[data-resort-id="near"]');
    expect(li.querySelector('svg[preserveAspectRatio="xMidYMid slice"]')).not.toBeNull();
    const ring = li.querySelector('[role="img"]');
    expect(ring.getAttribute('aria-label')).toMatch(/^GO, score \d+ out of 100$/);
    expect(li.textContent).toContain('GO');
    expect(li.textContent).toContain('5.0 cm');
    expect(li.textContent).toContain('10 km/h');
    expect(li.textContent).toContain('20.0 km, straight line');
    expect(li.textContent).toContain('Golden ski day Thu 17 Dec');
    const far = container.querySelector('li[data-resort-id="far"]');
    expect(far.textContent).toContain('NO-GO');
  });

  it('resort name is a link to resortHref(id), not a button', () => {
    renderResortCards(container, state(), handlers);
    const link = [...container.querySelectorAll('a')].find((a) => a.textContent === 'Mid Alp');
    expect(link.getAttribute('href')).toBe('#/resort/mid');
    expect(link.classList.contains('resort-title')).toBe(true);
    expect([...container.querySelectorAll('button')].some((b) => b.textContent === 'Mid Alp')).toBe(false);
  });

  it('checkbox toggles by id after ranking', () => {
    renderResortCards(container, state(), handlers);
    const box = container.querySelector('input[aria-label="Compare Far Peak"]');
    box.click();
    expect(handlers.onToggleCompare).toHaveBeenCalledWith('far');
    expect(container.querySelector('li[data-resort-id="far"] label').textContent).toContain('Compare');
  });

  it('checkboxes are disabled for others when 2 are chosen', () => {
    renderResortCards(container, state({ compareIds: ['near', 'far'] }), handlers);
    expect(container.querySelector('input[aria-label="Compare Near Hill"]').checked).toBe(true);
    expect(container.querySelector('input[aria-label="Compare Far Peak"]').disabled).toBe(false);
    expect(container.querySelector('input[aria-label="Compare Mid Alp"]').disabled).toBe(true);
  });

  it('aria-current on the selected card only', () => {
    renderResortCards(container, state({ selectedResortId: 'mid' }), handlers);
    expect(container.querySelector('li[data-resort-id="mid"]').getAttribute('aria-current')).toBe('true');
    expect(container.querySelectorAll('[aria-current]')).toHaveLength(1);
    // The selected look comes from the [aria-current] rule in style.css, not from a colour class.
    for (const li of container.querySelectorAll('li')) expect(li.className).toBe('resort-card');
  });

  it('each card is a .resort-card with a ranked badge, a golden pill and a compare label.check', () => {
    renderResortCards(container, state(), handlers);
    const li = container.querySelector('li[data-resort-id="near"]');
    expect(li.querySelector('.rank-badge').getAttribute('aria-label')).toBe('Rank 1');
    expect(li.querySelector('.golden').textContent).toBe('Golden ski day Thu 17 Dec');
    const label = li.querySelector('label.check');
    expect(label.querySelector('input[type="checkbox"]').getAttribute('aria-label')).toBe('Compare Near Hill');
    expect(label.textContent).toBe('Compare');
    expect(li.querySelector('.status')).not.toBeNull();
    expect(li.querySelector('.score-ring')).not.toBeNull();
  });

  it('loading / empty texts', () => {
    renderResortCards(container, state({ rows: [], loading: { ...LOADING, resorts: true } }), handlers);
    expect(container.textContent).toContain('Finding ski resorts nearby…');
    renderResortCards(container, state({ rows: [] }), handlers);
    expect(container.textContent).toContain('No resorts loaded yet.');
  });

  it('"…" while the weather loads', () => {
    renderResortCards(container, state({ loading: { ...LOADING, weather: true } }), handlers);
    const li = container.querySelector('li[data-resort-id="near"]');
    expect(li.textContent).toContain('…');
    expect(li.textContent).not.toContain('5.0 cm');
    expect(li.textContent).toContain('20.0 km, straight line');
  });

  it('shows the powder alarm badge at 15.1 cm and not at 15 cm', () => {
    renderResortCards(
      container,
      state({
        rows: [
          makeRow('p', 'Powder Bowl', day({ snowfallCm: 15.1 })),
          makeRow('q', 'Fifteen', day({ snowfallCm: 15 })),
        ],
      }),
      handlers,
    );
    const badges = container.querySelectorAll('[data-testid="powder-alarm"]');
    expect(badges).toHaveLength(1);
    expect(badges[0].closest('li').dataset.resortId).toBe('p');
    expect(badges[0].textContent).toContain('POWDER ALARM');
  });

  it('a row without a golden day says so', () => {
    renderResortCards(container, state({ rows: [{ ...makeRow('n', 'None', day()), goldenDay: null }] }), handlers);
    expect(container.textContent).toContain('Golden ski day: —');
  });

  it('name with markup renders as text', () => {
    const r = [makeRow('x', '<img src=x onerror=alert(1)>', day())];
    renderResortCards(container, state({ rows: r }), handlers);
    expect(container.querySelector('img')).toBeNull();
    expect(container.textContent).toContain('<img src=x onerror=alert(1)>');
  });

  it('shows the original name under the English name', () => {
    const row = makeRow('u', 'Uyazy-Tau', day());
    row.resort.originalName = 'Уязы-Тау';
    renderResortCards(container, state({ rows: [row] }), handlers);
    const link = container.querySelector('a[href="#/resort/u"]');
    expect(link.textContent).toBe('Uyazy-Tau');
    const original = link.parentElement.nextElementSibling;
    expect(original.tagName).toBe('P');
    expect(original.textContent).toBe('Уязы-Тау');
    expect(original.className).toBe('resort-meta');
    expect(original.nextElementSibling.textContent).toContain('km, straight line');
  });

  it('no secondary line for Latin names', () => {
    renderResortCards(container, state({ rows: [makeRow('n', 'Nordkette', day())] }), handlers);
    const link = container.querySelector('a[href="#/resort/n"]');
    expect(link.parentElement.nextElementSibling.textContent).toContain('km, straight line');
    expect(link.parentElement.parentElement.querySelectorAll('p')).toHaveLength(1);
  });

  it('renders the original name as text', () => {
    const row = makeRow('x', 'X', day());
    row.resort.originalName = '<b>bold</b>';
    renderResortCards(container, state({ rows: [row] }), handlers);
    expect(container.querySelector('b')).toBeNull();
    expect(container.textContent).toContain('<b>bold</b>');
  });
});

describe('renderTable', () => {
  let container;
  let handlers;
  beforeEach(() => {
    document.body.innerHTML = '';
    container = document.createElement('div');
    document.body.append(container);
    handlers = { resortHref: (id) => '#/resort/' + id, onToggleCompare: vi.fn() };
  });

  it('headers include all original columns + "#" + "Score"', () => {
    renderTable(container, state(), handlers);
    const heads = [...container.querySelectorAll('thead th')].map((th) => th.textContent.trim());
    expect(heads).toEqual([
      '#',
      'Compare',
      'Resort',
      'Distance (km, straight line)',
      'Temp (°C)',
      'Snow (cm/24 h)',
      'Snow depth (cm)',
      'Wind (km/h)',
      'Status',
      'Score',
      'Golden ski day',
    ]);
  });

  it('rows follow the ranked order with rank numbers and score rings', () => {
    renderTable(container, state(), handlers);
    const trs = [...container.querySelectorAll('tbody tr')];
    expect(trs.map((tr) => tr.querySelector('td').textContent)).toEqual(['1', '2', '3']);
    expect(trs[0].textContent).toContain('Near Hill');
    expect(trs[0].querySelector('[role="img"]').getAttribute('aria-label')).toMatch(/^GO, score/);
    expect(trs[0].querySelector('td:nth-child(8)').className).not.toContain('hidden');
  });

  it('shows the snow depth in its own right-aligned cell, … while loading', () => {
    renderTable(container, state(), handlers);
    const cell = () => container.querySelector('tbody td:nth-child(7)');
    expect(cell().textContent).toBe('80');
    expect([...cell().classList]).toEqual(expect.arrayContaining(['text-right', 'tabular-nums']));
    renderTable(container, state({ loading: { ...LOADING, weather: true } }), handlers);
    expect(cell().textContent).toBe('…');
  });

  it('shows the powder alarm in the Resort cell at 15.1 cm only', () => {
    renderTable(
      container,
      state({
        rows: [
          makeRow('p', 'Powder Bowl', day({ snowfallCm: 15.1 })),
          makeRow('q', 'Fifteen', day({ snowfallCm: 15 })),
        ],
      }),
      handlers,
    );
    const badges = container.querySelectorAll('[data-testid="powder-alarm"]');
    expect(badges).toHaveLength(1);
    expect(badges[0].closest('td').textContent).toContain('Powder Bowl');
    expect(badges[0].textContent).toContain('POWDER ALARM');
  });

  it('list and table show the same golden day as row.goldenDay', () => {
    const r = [makeRow('a', 'A', day())];
    renderTable(container, state({ rows: r }), handlers);
    expect(container.querySelector('tbody tr td:last-child').textContent).toBe('Thu 17 Dec');
    const ol = document.createElement('ol');
    renderResortCards(ol, state({ rows: r }), handlers);
    expect(ol.textContent).toContain('Golden ski day Thu 17 Dec');
  });

  it('is a .data-table whose golden pill is a .golden', () => {
    renderTable(container, state(), handlers);
    expect(container.querySelector('table').classList.contains('data-table')).toBe(true);
    expect(container.querySelector('tbody tr td:last-child .golden').textContent).toBe('Thu 17 Dec');
    expect(container.querySelector('tbody tr').className).toBe('cursor-pointer');
  });

  it('the selected row has aria-selected="true"', () => {
    renderTable(container, state({ selectedResortId: 'mid' }), handlers);
    const sel = [...container.querySelectorAll('tbody tr')].filter((tr) => tr.getAttribute('aria-selected') === 'true');
    expect(sel).toHaveLength(1);
    expect(sel[0].textContent).toContain('Mid Alp');
  });

  it('checkbox behaviour kept', () => {
    renderTable(container, state({ compareIds: ['near', 'far'] }), handlers);
    expect(container.querySelector('input[aria-label="Compare Mid Alp"]').disabled).toBe(true);
    container.querySelector('input[aria-label="Compare Far Peak"]').click();
    expect(handlers.onToggleCompare).toHaveBeenCalledWith('far');
  });

  it('the compare checkbox sits in a 44 px label.cell-check: a tap toggles compare and does not open the resort', () => {
    window.location.hash = '';
    renderTable(container, state(), handlers);
    const input = container.querySelector('input[aria-label="Compare Near Hill"]');
    const label = input.closest('label.cell-check');
    expect(label).not.toBeNull();
    expect(label.parentElement.tagName).toBe('TD');
    expect(input.classList.contains('h-4') && input.classList.contains('w-4')).toBe(true);
    expect(input.parentElement).toBe(label);
    label.click();
    expect(handlers.onToggleCompare).toHaveBeenCalledTimes(1);
    expect(handlers.onToggleCompare).toHaveBeenCalledWith('near');
    expect(window.location.hash).toBe('');
  });

  it('keeps the disabled checkbox state inside its label', () => {
    renderTable(container, state({ compareIds: ['near', 'far'] }), handlers);
    const mid = container.querySelector('input[aria-label="Compare Mid Alp"]');
    expect(mid.disabled).toBe(true);
    expect(mid.closest('label.cell-check')).not.toBeNull();
    expect(container.querySelector('input[aria-label="Compare Near Hill"]').checked).toBe(true);
  });

  it('the name link is a 44 px target and the row keeps its plain class', () => {
    renderTable(container, state(), handlers);
    const link = [...container.querySelectorAll('tbody a')].find((a) => a.textContent === 'Near Hill');
    for (const name of ['min-h-11', 'min-w-11', 'inline-flex', 'items-center'])
      expect(link.classList.contains(name), name).toBe(true);
    expect(link.classList.contains('resort-title')).toBe(true);
    expect(link.closest('tr').className).toBe('cursor-pointer');
  });

  it('resort name is a link to resortHref(id)', () => {
    renderTable(container, state(), handlers);
    const link = [...container.querySelectorAll('tbody a')].find((a) => a.textContent === 'Near Hill');
    expect(link.getAttribute('href')).toBe('#/resort/near');
    expect(container.querySelectorAll('tbody button')).toHaveLength(0);
  });

  it('shows the original name in the name cell, as text, only when set', () => {
    const row = makeRow('u', 'Uyazy-Tau', day());
    row.resort.originalName = '<b>Уязы-Тау</b>';
    renderTable(container, state({ rows: [row, makeRow('n', 'Nordkette', day())] }), handlers);
    const cellOf = (id) => container.querySelector(`a[href="#/resort/${id}"]`).closest('td');
    const original = cellOf('u').querySelector('span.block');
    expect(original.textContent).toBe('<b>Уязы-Тау</b>');
    expect(original.className).toBe('block resort-meta');
    expect(original.previousElementSibling.querySelector('a').textContent).toBe('Uyazy-Tau');
    expect(container.querySelector('b')).toBeNull();
    expect(cellOf('n').querySelector('span.block')).toBeNull();
  });

  it('keeps the loading / empty texts', () => {
    renderTable(container, state({ rows: [], loading: { ...LOADING, resorts: true } }), handlers);
    expect(container.textContent).toContain('Finding ski resorts nearby…');
    renderTable(container, state({ rows: [] }), handlers);
    expect(container.textContent).toContain('No resorts loaded yet.');
  });

  const LONG_NAME =
    'Estación Invernal y de Montaña Valgrande-Pajares, Estación Invernal y de Montaña Valgrande-Payares';
  const classes = (el) => el.className.split(/\s+/);

  it('lets the Resort cell wrap: no nowrap, a wrapping flex row with a min width, the name may break anywhere', () => {
    renderTable(container, state(), handlers);
    const cell = container.querySelector('tbody tr td:nth-child(3)');
    expect(classes(cell)).not.toContain('whitespace-nowrap');
    expect(classes(cell.firstElementChild)).toEqual(expect.arrayContaining(['flex', 'flex-wrap', 'min-w-40']));
    expect(classes(cell.firstElementChild)).not.toContain('inline-flex');
    expect(classes(cell.querySelector('a'))).toContain('wrap-anywhere');
  });

  it('keeps every other body cell on one line', () => {
    renderTable(container, state(), handlers);
    for (const tr of container.querySelectorAll('tbody tr')) {
      const others = [...tr.querySelectorAll('td')].filter((_, i) => i !== 2);
      expect(others).toHaveLength(10);
      for (const td of others) expect(classes(td)).toContain('whitespace-nowrap');
    }
  });

  it('tightens cell padding to px-2 and lets headers wrap', () => {
    renderTable(container, state(), handlers);
    for (const cell of container.querySelectorAll('thead th, tbody td')) {
      expect(classes(cell)).toContain('px-2');
      expect(classes(cell)).not.toContain('px-3');
    }
    for (const th of container.querySelectorAll('thead th')) expect(classes(th)).not.toContain('whitespace-nowrap');
  });

  it('renders a very long name in full beside the powder badge, with all eleven cells', () => {
    renderTable(container, state({ rows: [makeRow('long', LONG_NAME, day({ snowfallCm: 15.1 }))] }), handlers);
    expect(container.querySelectorAll('tbody td')).toHaveLength(11);
    const cell = container.querySelector('tbody td:nth-child(3)');
    expect(cell.querySelector('a').textContent).toBe(LONG_NAME);
    expect(cell.querySelector('.truncate, .text-ellipsis, .overflow-hidden')).toBeNull();
    expect(container.querySelector('[data-testid="powder-alarm"]').closest('td')).toBe(cell);
    for (const n of [9, 10, 11]) expect(container.querySelector(`tbody td:nth-child(${n})`).textContent).not.toBe('');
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
  beforeEach(() => {
    document.body.innerHTML = '';
    container = document.createElement('ol');
    document.body.append(container);
    handlers.onToggleCompare.mockClear();
  });

  it('card has an OpenSkiMap link beside (not inside) the name link', () => {
    renderResortCards(container, state({ rows: [withResort()] }), handlers);
    const link = container.querySelector('a[data-testid="openskimap-link"]');
    expect(link.getAttribute('href')).toBe(`https://openskimap.org/?obj=${ID}`);
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toBe('noopener noreferrer');
    expect(link.getAttribute('aria-label')).toBe('View Near Hill on OpenSkiMap (opens in a new tab)');
    expect(link.dataset.linkKind).toBe('area');
    expect(link.closest('button')).toBeNull();
    expect(link.closest('a')).toBe(link);
    const name = [...container.querySelectorAll('a')].find((a) => a.textContent === 'Near Hill');
    expect(name.getAttribute('href')).toBe(`#/resort/${ID}`);
    expect(name.contains(link)).toBe(false);
    expect(name.closest('button')).toBeNull();
  });

  it('card shows lifts, runs and country; zero is kept', () => {
    renderResortCards(container, state({ rows: [withResort()] }), handlers);
    expect(container.textContent).toContain('Lifts: 12 lifts');
    expect(container.textContent).toContain('34 runs');
    expect(container.textContent).toContain('Austria');
    renderResortCards(container, state({ rows: [withResort({ lifts: 0 })] }), handlers);
    expect(container.textContent).toContain('0 lifts');
  });

  it('Overpass card gets a map link and no stats', () => {
    renderResortCards(container, state({ rows: [osmRow()] }), handlers);
    expect(container.querySelector('a[data-testid="openskimap-link"]').dataset.linkKind).toBe('map');
    expect(container.querySelector('a[data-testid="openskimap-link"]').getAttribute('href')).toBe(
      'https://openskimap.org/#13/47.5/11.5',
    );
    for (const w of ['Lifts', 'Runs', 'Country', 'undefined']) expect(container.textContent).not.toContain(w);
  });

  it('no link when there is no usable URL', () => {
    renderResortCards(container, state(), handlers);
    expect(container.querySelector('a[data-testid="openskimap-link"]')).toBeNull();
  });

  it('table name cell has the link and the header has 11 columns', () => {
    renderTable(container, state({ rows: [withResort()] }), handlers);
    expect(container.querySelector('tbody td:nth-child(3) a[data-testid="openskimap-link"]')).not.toBeNull();
    expect(container.querySelectorAll('thead th')).toHaveLength(11);
  });

  const sizeLine = () => container.querySelector('tbody td:nth-child(3) [data-testid="resort-size"]');

  it('table shows lifts and runs under the resort name, outside the name link', () => {
    renderTable(container, state({ rows: [withResort()] }), handlers);
    expect(sizeLine().textContent).toBe('12 lifts · 34 runs');
    const name = container.querySelector('tbody td:nth-child(3) a');
    expect(name.textContent).toBe('Near Hill');
    expect(name.contains(sizeLine())).toBe(false);
  });

  it('table shows zero counts', () => {
    renderTable(container, state({ rows: [withResort({ lifts: 0 })] }), handlers);
    expect(sizeLine().textContent).toBe('0 lifts · 34 runs');
  });

  it('Overpass table row has no size line', () => {
    renderTable(container, state({ rows: [osmRow()] }), handlers);
    expect(sizeLine()).toBeNull();
    const cell = container.querySelector('tbody td:nth-child(3)').textContent;
    expect(cell).not.toMatch(/\d+ (lifts?|runs?)/);
    expect(cell).not.toContain('undefined');
  });

  it('table shows the original name first and the size line second, each once', () => {
    renderTable(container, state({ rows: [withResort({ originalName: 'Уязы-Тау' })] }), handlers);
    const cell = container.querySelector('tbody td:nth-child(3)');
    const lines = [...cell.querySelectorAll(':scope > span.block')];
    expect(lines.map((s) => s.textContent)).toEqual(['Уязы-Тау', '12 lifts · 34 runs']);
    expect(lines[1]).toBe(sizeLine());
  });

  it('table size line shows while weather loads', () => {
    renderTable(container, state({ rows: [withResort()], loading: { ...LOADING, weather: true } }), handlers);
    expect(sizeLine().textContent).toBe('12 lifts · 34 runs');
  });
});

describe('whole row / tile opens the resort', () => {
  const handlers = { resortHref: (id) => '#/resort/' + id, onToggleCompare: vi.fn() };
  const withMap = () => {
    const r = makeRow('near', 'Near Hill', day(), 20);
    r.resort = { ...r.resort, lat: 47, lon: 11 };
    return r;
  };
  let container;
  const setup = (render, tag) => {
    document.body.innerHTML = '';
    container = document.createElement(tag);
    document.body.append(container);
    window.location.hash = '';
    render(container, state({ rows: [withMap()] }), handlers);
  };
  const cases = [
    ['tile', renderResortCards, 'ol', 'li', 'p.resort-meta', 'resort-card'],
    ['row', renderTable, 'div', 'tbody tr', 'td:last-child', 'cursor-pointer'],
  ];

  it.each(cases)('clicking a non-interactive area of the %s navigates', (_n, render, tag, rowSel, areaSel, pointer) => {
    setup(render, tag);
    const row = container.querySelector(rowSel);
    expect(row.classList.contains(pointer)).toBe(true);
    container.querySelector(areaSel).click();
    expect(window.location.hash).toBe('#/resort/near');
  });

  it.each(cases)(
    'clicking the checkbox, its label, the OpenSkiMap link or the name in the %s does not navigate',
    (_n, render, tag) => {
      setup(render, tag);
      const targets = [
        container.querySelector('input[type=checkbox]'),
        container.querySelector('label'),
        container.querySelector('a[data-testid="openskimap-link"]'),
        [...container.querySelectorAll('a')].find((a) => a.textContent === 'Near Hill'),
      ].filter(Boolean);
      for (const el of targets) {
        el.addEventListener('click', (e) => e.preventDefault());
        el.click();
        expect(window.location.hash).toBe('');
      }
    },
  );

  it('ignores a click that ends a text selection', () => {
    setup(renderResortCards, 'ol');
    const spy = vi.spyOn(window, 'getSelection').mockReturnValue({ toString: () => 'Near' });
    container.querySelector('li p').click();
    spy.mockRestore();
    expect(window.location.hash).toBe('');
  });
});
