// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { statusBadge, scoreRing } from '../src/ui/badges.js';
import { renderDecisionCard } from '../src/ui/decisionCard.js';
import { formatDayLabel } from '../src/lib/dates.js';
import { fmtForecastElevation, fmtMetres } from '../src/ui/dom.js';
import { renderScoreHint } from '../src/ui/scoreHintCard.js';
import { HINT_NOTE } from '../src/lib/scoreHint.js';
import { SAFETY_DISCLAIMER } from '../src/config.js';
import { evaluateConditions, scoreConditions } from '../src/lib/decision.js';
import { hasPowderAlarm } from '../src/lib/matchScore.js';
import { powderBadge } from '../src/ui/badges.js';
import { classContrast } from './helpers/contrast.js';
import { PALETTE, contrastRatio } from '../src/ui/palette.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const css = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'style.css'), 'utf8');
const day = (over = {}) => ({
  date: '2026-12-15',
  temperatureC: -5,
  feelsLikeC: -5,
  gustKmh: 15,
  snowfallCm: 5,
  windKmh: 10,
  visibilityM: 10000,
  rainMmH: 0,
  precipitationMm: 0,
  snowDepthCm: 80,
  ...over,
});
const HOURS = [8, 9, 10, 11, 12, 13, 14, 15, 16, 17];
/** Ten synthetic hourly samples; `over(hour)` returns overrides for that hour. */
const hourly = (over = () => ({})) =>
  HOURS.map((hour) => ({
    hour,
    time: `2026-12-15T${String(hour).padStart(2, '0')}:00`,
    temperatureC: -5,
    snowfallCm: 0,
    windKmh: 10,
    visibilityM: 10000,
    ...over(hour),
  }));
const makeRow = (id, name, conditions, extra = {}) => ({
  resort: { id, name, distanceKm: 12.34, lat: 47, lon: 11 },
  conditions,
  decision: evaluateConditions(conditions, 'intermediate'),
  score: scoreConditions(conditions, 'intermediate'),
  powderAlarm: hasPowderAlarm(conditions),
  week: [],
  hourly: hourly(),
  goldenDay: { date: '2026-12-17', status: 'GO', score: 88, snowfallCm: 8, windKmh: 12, powderAlarm: false },
  ...extra,
});
const state = (over = {}) => ({
  rows: [],
  selectedResortId: null,
  date: '2026-12-15',
  level: 'intermediate',
  location: { label: 'Innsbruck', lat: 47.27, lon: 11.4 },
  loading: { location: false, resorts: false, weather: false, geocode: false },
  ...over,
});

describe('statusBadge', () => {
  it.each([
    ['GO', 'GO'],
    ['CAUTION', 'MAYBE'],
    ['NO-GO', 'NO-GO'],
    ['UNKNOWN', 'UNKNOWN'],
  ])('%s pill shows the status text and an SVG icon', (status, text) => {
    const pill = statusBadge(status);
    expect(pill.textContent.trim()).toBe(text);
    const modifier = { GO: 'go', CAUTION: 'maybe', 'NO-GO': 'nogo', UNKNOWN: 'unknown' }[status];
    expect([...pill.classList]).toEqual(['status', `status--${modifier}`]);
    const svg = pill.querySelector('svg');
    expect(svg.namespaceURI).toBe(SVG_NS);
    expect(svg.getAttribute('aria-hidden')).toBe('true');
  });
});

describe('powderBadge', () => {
  it('shows an aria-hidden snowflake and the words, with a label and high contrast', () => {
    for (const size of ['sm', 'md']) {
      const b = powderBadge({ size });
      expect(b.dataset.testid).toBe('powder-alarm');
      expect(b.classList.contains('powder-alarm')).toBe(true);
      expect(b.textContent).toContain('POWDER ALARM');
      expect(b.querySelector('[aria-hidden="true"]').textContent).toBe('\u2744\uFE0F');
      expect(b.getAttribute('aria-label')).toBe('Powder alarm: more than 15 cm of fresh snow');
      expect(b.getAttribute('title')).toBe('Powder alarm: more than 15 cm of fresh snow');
      expect(classContrast(css, '.powder-alarm')).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('only the sm pill (week tile) may wrap and uses tighter padding; md keeps the one-line pill', () => {
    const wraps = ['max-w-full', 'whitespace-normal', 'px-2'];
    for (const name of wraps) expect(powderBadge({ size: 'sm' }).classList.contains(name), name).toBe(true);
    for (const name of wraps) expect(powderBadge({ size: 'md' }).classList.contains(name), name).toBe(false);
  });
});

describe('scoreRing', () => {
  it('GO lg ring: aria-label, the number and the "/ 100" unit inside (the word lives beside the ring)', () => {
    const ring = scoreRing(89, 'GO', { size: 'lg' });
    expect(ring.getAttribute('role')).toBe('img');
    expect(ring.getAttribute('aria-label')).toBe('GO, score 89 out of 100');
    expect(ring.textContent).toBe('89/ 100');
    expect(ring.textContent).not.toContain('GO');
    expect(ring.querySelector('.score-ring__value > .score-ring__unit').textContent).toBe('/ 100');
    const circles = ring.querySelectorAll('circle');
    expect(circles).toHaveLength(2);
    const arc = circles[1];
    const len = Number(arc.getAttribute('stroke-dasharray'));
    expect(len).toBe(326.73);
    expect(Number(arc.getAttribute('stroke-dashoffset'))).toBeCloseTo(len * 0.11, 1);
    expect([...circles].map((c) => c.getAttribute('class'))).toEqual(['score-ring__track', 'score-ring__arc']);
    expect([...ring.classList]).toEqual(['score-ring', 'score-ring--lg', 'is-go']);
    expect(ring.querySelector('svg').getAttribute('viewBox')).toBe('0 0 120 120');
    expect(ring.querySelector('.score-ring__value').classList.contains('score-ring__value--word')).toBe(false);
  });

  it.each([
    ['CAUTION', ['score-ring', 'is-maybe']],
    ['NO-GO', ['score-ring', 'is-nogo']],
    ['UNKNOWN', ['score-ring']],
  ])('%s sm ring has the classes %j, no unit and no word modifier', (status, classes) => {
    const ring = scoreRing(status === 'UNKNOWN' ? null : 50, status, { size: 'sm' });
    expect([...ring.classList]).toEqual(classes);
    expect(ring.querySelector('.score-ring__value').classList.contains('score-ring__value--word')).toBe(false);
    expect(ring.querySelector('.score-ring__unit')).toBeNull();
  });

  it('sm ring shows the score number', () => {
    const ring = scoreRing(42, 'CAUTION', { size: 'sm' });
    expect(ring.textContent).toBe('42');
    expect(ring.getAttribute('aria-label')).toBe('MAYBE, score 42 out of 100');
  });

  it('CAUTION lg ring shows the number inside, not the word', () => {
    const ring = scoreRing(42, 'CAUTION', { size: 'lg' });
    expect(ring.textContent).toBe('42/ 100');
    expect(ring.getAttribute('aria-label')).toBe('MAYBE, score 42 out of 100');
  });

  it('UNKNOWN ring: "No data" label and "–"', () => {
    const sm = scoreRing(null, 'UNKNOWN', { size: 'sm' });
    expect(sm.getAttribute('aria-label')).toBe('No data');
    expect(sm.textContent).toBe('–');
    const lg = scoreRing(null, 'UNKNOWN');
    expect(lg.getAttribute('aria-label')).toBe('No data');
    expect(lg.textContent).toBe('–');
    expect(lg.querySelector('.score-ring__unit')).toBeNull();
    const arc = lg.querySelectorAll('circle')[1];
    expect(Number(arc.getAttribute('stroke-dashoffset'))).toBeCloseTo(Number(arc.getAttribute('stroke-dasharray')), 5);
  });
});

describe('renderDecisionCard', () => {
  let container;
  let handlers;
  beforeEach(() => {
    document.body.innerHTML = '';
    container = document.createElement('section');
    document.body.append(container);
    handlers = { resortsHref: '#/resorts?lat=47&lon=11' };
  });

  it('loading placeholder: focusable h2#decision-title "Loading resort…"', () => {
    for (const loading of [{ resorts: true }, { weather: true }]) {
      renderDecisionCard(
        container,
        state({ selectedResortId: 'a', loading: { ...state().loading, ...loading } }),
        handlers,
      );
      const title = container.querySelector('h2#decision-title');
      expect(title.textContent).toBe('Loading resort…');
      expect(title.getAttribute('tabindex')).toBe('-1');
      expect(container.textContent).not.toContain('Select a resort in the list');
    }
  });

  it('not-found placeholder: focusable h2#decision-title "Resort not found"', () => {
    renderDecisionCard(container, state({ rows: [makeRow('a', 'A', day())], selectedResortId: 'zzz' }), handlers);
    const title = container.querySelector('h2#decision-title');
    expect(title.textContent).toBe('Resort not found');
    expect(title.getAttribute('tabindex')).toBe('-1');
    expect(container.textContent).not.toContain('Select a resort in the list');
    expect(container.textContent).not.toContain('Loading resort');
  });

  it('keeps #decision-title focus across a re-render (placeholder to card and card to card)', () => {
    const rows = [makeRow('a', 'A', day())];
    const loading = { ...state().loading, weather: true };
    renderDecisionCard(container, state({ selectedResortId: 'a', loading }), handlers);
    container.querySelector('#decision-title').focus();
    renderDecisionCard(container, state({ rows, selectedResortId: 'a' }), handlers);
    expect(document.activeElement).toBe(container.querySelector('#decision-title'));
    expect(document.activeElement.textContent).toBe('A');
    renderDecisionCard(container, state({ rows, selectedResortId: 'a' }), handlers);
    expect(document.activeElement).toBe(container.querySelector('#decision-title'));
  });

  it('does not steal focus for #decision-title when it was not focused', () => {
    const rows = [makeRow('a', 'A', day())];
    const other = document.createElement('button');
    document.body.append(other);
    other.focus();
    renderDecisionCard(container, state({ rows, selectedResortId: 'a' }), handlers);
    renderDecisionCard(container, state({ rows, selectedResortId: 'a' }), handlers);
    expect(document.activeElement).toBe(other);
  });

  it('the name block holds title, original name, alarm, location line, facts and links, in that order', () => {
    const row = makeRow('a', 'Nordkette', day({ snowfallCm: 20 }));
    Object.assign(row.resort, {
      originalName: 'Nordkette Innsbruck',
      source: 'openskimap',
      id: 'a',
      country: 'AT',
      lifts: 3,
      runs: 5,
      lat: 47.29295,
      lon: 11.39104,
      website: 'https://www.nordkette.com/',
    });
    renderDecisionCard(container, state({ rows: [row], selectedResortId: 'a' }), handlers);
    const title = container.querySelector('h2#decision-title');
    const name = title.closest('.decision-verdict__name');
    expect(name).not.toBeNull();
    expect(name.classList.contains('wrap-anywhere')).toBe(true);
    expect(title.classList.contains('t-xl')).toBe(true);
    const kids = [...name.children];
    expect(kids[0]).toBe(title);
    expect(kids[1].dataset.testid).toBe('original-name');
    expect(kids[2].classList.contains('decision-verdict__alarm')).toBe(true);
    expect(kids[2].querySelector('[data-testid="powder-alarm"]')).not.toBeNull();
    expect(kids[3].textContent).toContain('12.3 km, straight line from Innsbruck · Tue 15 Dec');
    expect(kids[3].querySelector('svg')).not.toBeNull();
    expect(kids[4].dataset.testid).toBe('resort-facts');
    expect(kids[4].classList.contains('decision-verdict__source')).toBe(true);
    expect(kids[5].dataset.testid).toBe('resort-links');
    expect(kids).toHaveLength(6);
    expect(name.closest('.decision-verdict').parentElement.classList.contains('decision-card')).toBe(true);
  });

  it('has no mountain scene: the card carries no scene svg and no scene plate', () => {
    renderDecisionCard(container, state({ rows: [makeRow('a', 'Nordkette', day())], selectedResortId: 'a' }), handlers);
    expect(container.querySelector('svg[preserveAspectRatio="xMidYMid slice"]')).toBeNull();
    expect(container.querySelector('svg[preserveAspectRatio="xMidYMax slice"]')).toBeNull();
    expect(container.querySelector('.scene-plate')).toBeNull();
    expect(container.firstElementChild.className).toContain('decision-card');
    expect(container.firstElementChild.className).not.toContain('overflow-hidden');
  });

  it.each([
    ['GO', 'GO', 'verdict--go', day()],
    ['MAYBE', 'MAYBE', 'verdict--maybe', day({ windKmh: 40 })],
    ['NO-GO', 'NO-GO', 'verdict--nogo', day({ windKmh: 70 })],
    ['UNKNOWN', 'No data', 'verdict--unknown', null],
  ])('a %s resort shows the verdict word %j with class %s', (_label, word, modifier, conditions) => {
    const row = makeRow('v', 'Verdict', conditions, { goldenDay: null });
    renderDecisionCard(container, state({ rows: [row], selectedResortId: 'v' }), handlers);
    const el = container.querySelector('[data-testid="verdict-word"]');
    expect(el.textContent).toBe(word);
    expect([...el.classList]).toEqual(['verdict', modifier]);
    expect(el.closest('.decision-verdict__word')).not.toBeNull();
    // The word and the ring sit together in the verdict block, the ring first.
    const block = el.closest('.decision-verdict__verdict');
    expect(block.firstElementChild.classList.contains('score-ring--lg')).toBe(true);
    expect(block.firstElementChild.nextElementSibling.classList.contains('decision-verdict__word')).toBe(true);
  });

  it('shows ring, verdict word, caption, four tiles, summary and the lift note', () => {
    const row = makeRow('a', 'Nordkette', day());
    renderDecisionCard(container, state({ rows: [row], selectedResortId: 'a' }), handlers);

    const title = container.querySelector('h2#decision-title');
    expect(title.textContent).toBe('Nordkette');
    expect(title.getAttribute('tabindex')).toBe('-1');
    expect(container.textContent).toContain('12.3 km, straight line from Innsbruck · Tue 15 Dec');

    const ring = container.querySelector('[role="img"]');
    expect(ring.getAttribute('aria-label')).toBe(`GO, score ${row.score} out of 100`);
    expect(ring.textContent).toBe(`${row.score}/ 100`);
    expect(container.querySelector('[data-testid="verdict-word"]').textContent).toBe('GO');
    expect(container.querySelector('[data-testid="score-line"]').textContent).toBe('Match Score for Intermediate');

    const tiles = container.querySelector('[data-testid="stat-tiles"]');
    expect(tiles.children).toHaveLength(4);
    expect([...tiles.classList]).toEqual(expect.arrayContaining(['grid-cols-2', 'sm:grid-cols-4']));
    expect(tiles.textContent).toContain('Snow depth');
    expect(tiles.textContent).toContain('80 cm');
    expect(tiles.textContent).toContain('Temperature');
    expect(tiles.textContent).toContain('-5.0 °C');
    expect(tiles.textContent).toContain('Wind');
    expect(tiles.textContent).toContain('10 km/h');
    expect(tiles.textContent).toContain('Fresh snow');
    expect(tiles.textContent).toContain('5.0 cm');
    expect(tiles.querySelectorAll('svg')).toHaveLength(4);

    const summary = container.querySelector('[data-testid="decision-summary"]');
    expect(summary.textContent).toBe('Fresh snow, a solid snow base, light winds and comfortable temperatures.');
    expect([...summary.classList]).toEqual(expect.arrayContaining(['summary', 'summary--go']));
    expect(tiles.querySelectorAll('.tile .tile__value')).toHaveLength(4);
    expect(tiles.querySelectorAll('.tile .tile__label')).toHaveLength(4);
    expect(ring.classList.contains('score-ring--lg')).toBe(true);
    expect(container.textContent).toContain('Check official lift status before leaving.');
    expect(container.textContent).not.toContain('Compare resorts');
  });

  it('the summary box and the lift note sit together in the stats foot', () => {
    renderDecisionCard(container, state({ rows: [makeRow('a', 'Nordkette', day())], selectedResortId: 'a' }), handlers);
    const stats = container.querySelector('.decision-stats');
    const foot = stats.querySelector('.decision-stats__foot');
    const summary = container.querySelector('[data-testid="decision-summary"]');
    expect(summary.parentElement).toBe(foot);
    const note = summary.nextElementSibling;
    expect(note.textContent).toBe('Check official lift status before leaving.');
    expect(note.querySelector('svg')).not.toBeNull();
    expect(stats.firstElementChild.dataset.testid).toBe('stat-tiles');
    expect(stats.lastElementChild).toBe(foot);
  });

  it('has no "All resorts" link of its own: the page header owns it', () => {
    const row = makeRow('a', 'Nordkette', day());
    row.resort = { ...row.resort, lat: 47.29, lon: 11.39, website: 'https://www.nordkette.com/' };
    renderDecisionCard(container, state({ rows: [row], selectedResortId: 'a' }), handlers);
    expect([...container.querySelectorAll('a')].some((a) => a.textContent.includes('All resorts'))).toBe(false);
    expect([...container.querySelectorAll('a')].map((a) => a.getAttribute('href'))).not.toContain(handlers.resortsHref);
    expect([...container.querySelectorAll('button')].some((b) => b.textContent.includes('resorts'))).toBe(false);
  });

  it('the snow depth tile shows — for an unknown depth', () => {
    const row = makeRow('a', 'Nordkette', day({ snowDepthCm: null }));
    renderDecisionCard(container, state({ rows: [row], selectedResortId: 'a' }), handlers);
    const tile = container.querySelector('[data-testid="stat-tiles"]').children[3];
    expect(tile.textContent).toBe('—Snow depth');
  });

  it.each([
    [{ m: 1568, basis: 'mid-mountain' }, 'Forecast for 1,568 m (mid-mountain)'],
    [{ m: 1097, basis: 'location' }, 'Forecast for 1,097 m (resort location)'],
  ])('shows the forecast elevation caption %j right after the stat tiles', (forecastElevation, text) => {
    const row = makeRow('a', 'Nordkette', day(), { forecastElevation });
    renderDecisionCard(container, state({ rows: [row], selectedResortId: 'a' }), handlers);
    const caption = container.querySelector('[data-testid="stat-tiles"]').nextElementSibling;
    expect(caption.getAttribute('data-testid')).toBe('forecast-elevation');
    expect(caption.textContent).toBe(text);
  });

  it('shows no forecast elevation caption without data', () => {
    const row = makeRow('a', 'Nordkette', day(), { forecastElevation: null });
    renderDecisionCard(container, state({ rows: [row], selectedResortId: 'a' }), handlers);
    expect(container.querySelector('[data-testid="forecast-elevation"]')).toBeNull();
  });

  it('details contain all six values, reasons and the golden ski day', () => {
    const row = makeRow('a', 'Nordkette', day());
    renderDecisionCard(container, state({ rows: [row], selectedResortId: 'a' }), handlers);
    const details = container.querySelector('details#decision-details');
    expect(details.open).toBe(false);
    expect(details.querySelector('summary').textContent).toContain('Details');
    // A <summary> is a tap target too: 44 px (min-h-11), and flex keeps the chevron at the right edge.
    expect(details.querySelector('summary').classList.contains('min-h-11')).toBe(true);
    const terms = [...details.querySelectorAll('dt')].map((d) => d.textContent);
    expect(terms).toEqual([
      'Temperature',
      'Feels like',
      'Fresh snow',
      'Snow depth',
      'Wind',
      'Gusts',
      'Visibility',
      'Rain',
    ]);
    expect(details.querySelectorAll('li')).toHaveLength(row.decision.reasons.length);
    for (const r of row.decision.reasons) expect(details.textContent).toContain(r.message);
    expect(details.querySelectorAll('li svg').length).toBe(row.decision.reasons.length);
    expect(details.textContent).toContain('Golden ski day: Thu 17 Dec (Match Score 88, 8.0 cm snow)');
    expect(details.querySelector('.golden-line').textContent).toContain('Golden ski day: Thu 17 Dec');
    expect(details.className).toContain('border-line');
    expect(details.textContent).toContain('12.3 km, straight line');
    expect(details.textContent).toContain('level Intermediate');
  });

  it('lists a PARTIAL_DATA reason in the details', () => {
    const row = makeRow('a', 'Nordkette', day());
    row.decision = {
      ...row.decision,
      reasons: [
        ...row.decision.reasons,
        { code: 'PARTIAL_DATA', severity: 'info', message: 'Partial data: some hours are missing' },
      ],
    };
    renderDecisionCard(container, state({ rows: [row], selectedResortId: 'a' }), handlers);
    const details = container.querySelector('details#decision-details');
    expect(details.textContent).toContain('Partial data');
    expect(details.querySelectorAll('li svg').length).toBe(row.decision.reasons.length);
  });

  it('details stay open on re-render of the same resort and close on a new resort', () => {
    const rows = [makeRow('a', 'A', day()), makeRow('b', 'B', day({ windKmh: 33 }))];
    renderDecisionCard(container, state({ rows, selectedResortId: 'a' }), handlers);
    container.querySelector('#decision-details').open = true;
    renderDecisionCard(container, state({ rows, selectedResortId: 'a' }), handlers);
    expect(container.querySelector('#decision-details').open).toBe(true);
    renderDecisionCard(container, state({ rows, selectedResortId: 'b' }), handlers);
    expect(container.querySelector('#decision-details').open).toBe(false);
    expect(container.dataset.resortId).toBe('b');
  });

  it('UNKNOWN card shows "–" in the ring and "No data" as the word and in the caption', () => {
    const row = makeRow('u', 'Unknown Peak', null, { goldenDay: null });
    renderDecisionCard(container, state({ rows: [row], selectedResortId: 'u' }), handlers);
    const ring = container.querySelector('[role="img"]');
    expect(ring.getAttribute('aria-label')).toBe('No data');
    expect(ring.textContent).toBe('–');
    expect(container.querySelector('[data-testid="verdict-word"]').textContent).toBe('No data');
    expect(container.querySelector('[data-testid="score-line"]').textContent).toBe(
      'No data · Match Score for Intermediate',
    );
    expect(container.querySelector('[data-testid="stat-tiles"]').textContent).toContain('—');
    expect(container.querySelector('[data-testid="decision-summary"]').textContent).toBe(
      'No forecast data for this date.',
    );
    expect(container.textContent).toContain('Golden ski day: none this week.');
  });

  it('shows the powder alarm next to the title at 15.1 cm, not at 15 cm', () => {
    renderDecisionCard(
      container,
      state({ rows: [makeRow('p', 'Powder Bowl', day({ snowfallCm: 15.1 }))], selectedResortId: 'p' }),
      handlers,
    );
    const badge = container.querySelector('[data-testid="powder-alarm"]');
    expect(badge.textContent).toContain('POWDER ALARM');
    expect(badge.parentElement.classList.contains('decision-verdict__alarm')).toBe(true);
    expect(badge.parentElement.previousElementSibling.id).toBe('decision-title');
    renderDecisionCard(
      container,
      state({ rows: [makeRow('q', 'Fifteen', day({ snowfallCm: 15 }))], selectedResortId: 'q' }),
      handlers,
    );
    expect(container.querySelector('[data-testid="powder-alarm"]')).toBeNull();
  });

  it('level label comes from the new profiles', () => {
    const conditions = day();
    const row = makeRow('e', 'E', conditions, {
      decision: evaluateConditions(conditions, 'powder'),
      score: scoreConditions(conditions, 'powder'),
    });
    renderDecisionCard(container, state({ rows: [row], selectedResortId: 'e' }), handlers);
    expect(container.textContent).toContain('level Powder Chaser');
  });

  it('name with markup renders as text', () => {
    const row = makeRow('x', '<img src=x onerror=alert(1)>', day());
    renderDecisionCard(
      container,
      state({ rows: [row], selectedResortId: 'x', location: { label: '<b>bold</b>' } }),
      handlers,
    );
    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('b')).toBeNull();
    expect(container.querySelector('#decision-title').textContent).toBe('<img src=x onerror=alert(1)>');
  });

  it('heading shows the English name with the original name in smaller text under it', () => {
    const row = makeRow('u', 'Uyazy-Tau', day());
    row.resort.originalName = 'Уязы-Тау';
    renderDecisionCard(container, state({ rows: [row], selectedResortId: 'u' }), handlers);
    const title = container.querySelector('#decision-title');
    expect(title.textContent).toBe('Uyazy-Tau');
    const original = container.querySelector('[data-testid="original-name"]');
    expect(original.textContent).toBe('Уязы-Тау');
    expect(original.className).toContain('t-sm');
    expect(title.nextElementSibling).toBe(original);
    expect(original.parentElement.classList.contains('decision-verdict__name')).toBe(true);
    expect(original.classList.contains('muted')).toBe(true);
  });

  it('heading has no original-name line when the resort has none, and renders one with markup as text', () => {
    renderDecisionCard(
      container,
      state({ rows: [makeRow('l', 'Latin Only', day())], selectedResortId: 'l' }),
      handlers,
    );
    expect(container.querySelector('[data-testid="original-name"]')).toBeNull();
    const row = makeRow('m', 'Markup', day());
    row.resort.originalName = '<b>原名</b>';
    renderDecisionCard(container, state({ rows: [row], selectedResortId: 'm' }), handlers);
    expect(container.querySelector('b')).toBeNull();
    expect(container.querySelector('[data-testid="original-name"]').textContent).toBe('<b>原名</b>');
  });
});

describe('renderDecisionCard hourly chart', () => {
  let container;
  beforeEach(() => {
    document.body.innerHTML = '';
    container = document.createElement('section');
    document.body.append(container);
  });
  const svgOf = () => container.querySelector('[data-testid="hourly-svg"]');
  const crosshairHour = () => container.querySelector('[data-testid="crosshair"]')?.dataset.hour ?? null;
  const press = (k) => svgOf().dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
  const cell08 = (col) =>
    container.querySelector('[data-testid="hourly-table-details"] tbody tr').querySelectorAll('td')[col].textContent;

  it('the chart is its own section: after the stats section and before the details', () => {
    renderDecisionCard(container, state({ rows: [makeRow('a', 'A', day())], selectedResortId: 'a' }));
    const stats = container.querySelector('.decision-stats');
    expect(stats.nextElementSibling.dataset.testid).toBe('hourly-chart');
    expect(stats.nextElementSibling.nextElementSibling.id).toBe('decision-details');
    expect(stats.previousElementSibling.classList.contains('decision-verdict')).toBe(true);
    expect(container.querySelector('[data-testid="decision-summary"]').closest('.decision-stats')).toBe(stats);
    expect(container.querySelector('[data-testid="hourly-hint"]').textContent).toBe(
      'Steady conditions from 08:00 to 17:00.',
    );
  });

  it('a row without hourly data shows the empty note', () => {
    renderDecisionCard(
      container,
      state({ rows: [makeRow('a', 'A', null, { hourly: null, goldenDay: null })], selectedResortId: 'a' }),
    );
    expect(container.querySelector('[data-testid="hourly-empty"]')).not.toBeNull();
    expect(svgOf()).toBeNull();
  });

  it('level re-render moves the wind caution line and changes the hint', () => {
    const rows = [makeRow('a', 'A', day(), { hourly: hourly((h) => (h >= 14 ? { windKmh: 25 } : {})) })];
    renderDecisionCard(container, state({ rows, selectedResortId: 'a' }));
    expect(container.querySelector('[data-threshold="caution"]').dataset.value).toBe('30');
    const before = container.querySelector('[data-testid="hourly-hint"]').textContent;
    renderDecisionCard(container, state({ rows, selectedResortId: 'a', level: 'beginner' }));
    expect(container.querySelector('[data-threshold="caution"]').dataset.value).toBe('20');
    expect(container.querySelector('[data-threshold-line="caution"]')).not.toBeNull();
    const after = container.querySelector('[data-testid="hourly-hint"]').textContent;
    expect(after).not.toBe(before);
    expect(after).toContain('Wind picks up after 13:00');
  });

  it('an all-zero snowfall day shows the collapsed snow row', () => {
    renderDecisionCard(container, state({ rows: [makeRow('a', 'A', day())], selectedResortId: 'a' }));
    const snow = container.querySelector('g[data-panel="snow"]');
    expect(snow.dataset.collapsed).toBe('true');
    expect(snow.textContent).toContain('No snowfall expected');
  });

  it("switching resort shows that resort's hours", () => {
    const rows = [
      makeRow('a', 'A', day(), { hourly: hourly(() => ({ temperatureC: -7 })) }),
      makeRow('b', 'B', day(), { hourly: hourly(() => ({ temperatureC: 1.5 })) }),
    ];
    renderDecisionCard(container, state({ rows, selectedResortId: 'a' }));
    expect(cell08(0)).toBe('-7.0');
    renderDecisionCard(container, state({ rows, selectedResortId: 'b' }));
    expect(cell08(0)).toBe('1.5');
  });

  it('crosshair and focus carry over a re-render of the same resort and date', () => {
    const rows = [makeRow('a', 'A', day())];
    renderDecisionCard(container, state({ rows, selectedResortId: 'a' }));
    svgOf().focus();
    press('ArrowRight');
    press('ArrowRight');
    expect(crosshairHour()).toBe('10');
    renderDecisionCard(container, state({ rows, selectedResortId: 'a' }));
    expect(document.activeElement).toBe(svgOf());
    expect(crosshairHour()).toBe('10');
  });

  it('hover hour carries over without focus; a date change clears it', () => {
    const rows = [makeRow('a', 'A', day())];
    renderDecisionCard(container, state({ rows, selectedResortId: 'a' }));
    svgOf().querySelector('rect[data-col="13"]').dispatchEvent(new Event('pointerenter'));
    renderDecisionCard(container, state({ rows, selectedResortId: 'a' }));
    expect(crosshairHour()).toBe('13');
    expect(document.activeElement).not.toBe(svgOf());
    const nextDay = [makeRow('a', 'A', day({ date: '2026-12-16' }))];
    renderDecisionCard(container, state({ rows: nextDay, selectedResortId: 'a', date: '2026-12-16' }));
    expect(crosshairHour()).toBeNull();
  });

  it('a resort change clears the active hour and does not steal focus', () => {
    const rows = [makeRow('a', 'A', day()), makeRow('b', 'B', day())];
    renderDecisionCard(container, state({ rows, selectedResortId: 'a' }));
    svgOf().focus();
    press('End');
    renderDecisionCard(container, state({ rows, selectedResortId: 'b' }));
    expect(crosshairHour()).toBeNull();
    expect(document.activeElement).not.toBe(svgOf());
  });

  it('the no-row placeholder has no chart and forgets the chart hour', () => {
    const rows = [makeRow('a', 'A', day())];
    renderDecisionCard(container, state({ rows, selectedResortId: 'a' }));
    svgOf().focus();
    renderDecisionCard(container, state({ rows, selectedResortId: null }));
    expect(container.querySelector('[data-testid="hourly-chart"]')).toBeNull();
    expect(container.dataset.chartHour).toBeUndefined();
    expect(container.dataset.chartDate).toBeUndefined();
  });
});

describe('renderScoreHint', () => {
  const hintOf = (s) => {
    const container = document.createElement('section');
    renderScoreHint(container, s);
    return container;
  };
  const selected = (row, over = {}) => state({ rows: [row], selectedResortId: row.resort.id, ...over });

  it('shows the hint on the detail step for a GO, a MAYBE and a NO-GO resort', () => {
    const cases = [
      ['GO', makeRow('g', 'Golden', day())],
      ['MAYBE', makeRow('m', 'Middle', day({ windKmh: 40 }))],
      ['NO-GO', makeRow('n', 'Nope', day({ windKmh: 70 }))],
    ];
    for (const [label, row] of cases) {
      const c = hintOf(selected(row));
      expect(c.hidden).toBe(false);
      expect(c.querySelector('h2#score-hint-title').textContent).toBe('Why this score?');
      expect(c.querySelector('[data-testid="hint-resort"]').textContent).toBe(row.resort.name);
      const verdict = c.querySelector('[data-testid="hint-verdict"]').textContent;
      expect(verdict).toBe(`${label} · ${row.decision.score}/100 for Intermediate`);
      expect(c.textContent).not.toMatch(/caution/i);
      expect(c.querySelector('[data-testid="hint-factors"] li')).not.toBeNull();
      expect(c.querySelector('[data-testid="hint-closing"]').textContent).toBe(SAFETY_DISCLAIMER);
    }
  });

  it('has the design head: a sparkles title, a "Rule-based" chip, the resort and the no-AI note', () => {
    const c = hintOf(selected(makeRow('g', 'Golden', day())));
    const card = c.firstElementChild;
    expect([...card.classList]).toEqual(expect.arrayContaining(['card', 'hint-card']));
    const title = c.querySelector('h2#score-hint-title');
    expect(title.textContent).toBe('Why this score?');
    expect(title.querySelector('svg[aria-hidden="true"]')).not.toBeNull();
    expect(title.classList.contains('card-title')).toBe(true);
    const head = c.querySelector('.hint-card__head');
    expect(title.closest('.hint-card__bar').parentElement).toBe(head);
    const chip = head.querySelector('.hint-card__bar .chip');
    expect(chip.textContent).toBe('Rule-based');
    expect(head.querySelector('[data-testid="hint-resort"]').textContent).toBe('Golden');
    expect(head.querySelector('[data-testid="hint-note"]').textContent).toBe(HINT_NOTE);
    expect(head.nextElementSibling.classList.contains('hint-card__body')).toBe(true);
    // Not the design's AI card (docs.test.js bans the product name itself): no "Ask" title, no AI that can be wrong.
    expect(c.textContent).not.toMatch(/\bAI can be wrong\b|\bAsk\b/i);
  });

  it('lists each section as icon points: an aria-hidden icon and the text in a span', () => {
    const c = hintOf(selected(makeRow('n', 'Nope', day({ windKmh: 70, snowfallCm: 35 }))));
    const lead = c.querySelector('[data-testid="hint-verdict"]');
    expect(lead.classList.contains('hint-card__lead')).toBe(true);
    const icons = { 'hint-safety': 'text-maybe-ink', 'hint-factors': 'text-go-ink', 'hint-holdback': 'text-ink-muted' };
    for (const [id, tone] of Object.entries(icons)) {
      const section = c.querySelector(`[data-testid="${id}"]`);
      expect(section, id).not.toBeNull();
      const points = section.querySelector('ul.hint-card__points');
      expect(points.className).not.toContain('list-disc');
      const items = [...points.querySelectorAll('li')];
      expect(items.length, id).toBeGreaterThan(0);
      for (const li of items) {
        expect(li.querySelector(':scope > svg[aria-hidden="true"]'), id).not.toBeNull();
        expect(li.querySelector(':scope > svg').getAttribute('class'), id).toContain(tone);
        expect(li.querySelector(':scope > span').textContent.length, id).toBeGreaterThan(0);
        expect(li.children).toHaveLength(2);
      }
    }
  });

  it('gives the resort context points the mountain icon', () => {
    const row = makeRow('g', 'Golden', day());
    const profile = { resortId: 'g', status: 'ready', data: { minElevationM: 1200, maxElevationM: 2400 } };
    const c = hintOf(selected(row, { profile }));
    const li = c.querySelector('[data-testid="hint-context"] li');
    expect(li.querySelector('svg').getAttribute('class')).toContain('text-ink-muted');
    expect(li.querySelector('span').textContent).toContain('Elevation 1,200–2,400 m');
  });

  it('shows no note while it waits for the forecast', () => {
    const row = makeRow('g', 'Golden', day());
    const c = hintOf(selected(row, { loading: { ...state().loading, weather: true } }));
    expect(c.querySelector('[data-testid="hint-note"]')).toBeNull();
    expect(c.querySelector('.chip').textContent).toBe('Rule-based');
    expect(c.querySelector('.hint-card__body').textContent).toBe('The hint appears once the forecast has loaded.');
  });

  it('renders the safety list before the factors', () => {
    const row = makeRow('n', 'Nope', day({ windKmh: 70, snowfallCm: 35 }));
    const c = hintOf(selected(row));
    const safety = c.querySelector('[data-testid="hint-safety"]');
    const factors = c.querySelector('[data-testid="hint-factors"]');
    expect(safety.querySelector('h3').textContent).toBe('Safety first');
    expect(safety.querySelectorAll('li').length).toBeGreaterThanOrEqual(2);
    expect(safety.compareDocumentPosition(factors) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(c.querySelector('[data-testid="hint-holdback"] h3').textContent).toBe('What holds it back');
  });

  it('shows the no-AI note as visible text', () => {
    const note = hintOf(selected(makeRow('g', 'Golden', day()))).querySelector('[data-testid="hint-note"]');
    expect(note.textContent).toBe(HINT_NOTE);
    expect(note.hidden).toBe(false);
    expect(note.className).not.toContain('sr-only');
    expect(note.closest('[hidden]')).toBeNull();
  });

  it('has no controls: no buttons, inputs, forms or links', () => {
    const c = hintOf(selected(makeRow('n', 'Nope', day({ windKmh: 70 }))));
    expect(c.querySelector('button, input, textarea, select, form, a')).toBeNull();
  });

  it('renders resort data with markup as text', () => {
    const name = '<img src=x onerror=alert(1)>';
    const c = hintOf(selected(makeRow('x', name, day())));
    expect(c.querySelector('img')).toBeNull();
    expect(c.querySelector('[data-testid="hint-resort"]').textContent).toBe(name);
  });

  it('is hidden and empty without a selected row, and waits for the forecast', () => {
    const c = document.createElement('section');
    c.append(document.createElement('p'));
    renderScoreHint(c, state());
    expect(c.hidden).toBe(true);
    expect(c.childElementCount).toBe(0);
    const row = makeRow('g', 'Golden', day());
    renderScoreHint(c, selected(row, { loading: { ...state().loading, weather: true } }));
    expect(c.hidden).toBe(false);
    expect(c.textContent).toContain('The hint appears once the forecast has loaded.');
    expect(c.querySelector('[data-testid="hint-verdict"]')).toBeNull();
  });

  it('uses the profile only when it is ready for the selected resort', () => {
    const row = makeRow('g', 'Golden', day());
    const data = { minElevationM: 1200, maxElevationM: 2400 };
    const foreign = hintOf(selected(row, { profile: { resortId: 'other', status: 'ready', data } }));
    expect(foreign.textContent).not.toContain('Elevation');
    const own = hintOf(selected(row, { profile: { resortId: 'g', status: 'ready', data } }));
    expect(own.querySelector('[data-testid="hint-context"]').textContent).toContain(
      'Elevation 1,200–2,400 m (1,200 m vertical)',
    );
  });

  it('makes no network request', () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    try {
      hintOf(selected(makeRow('g', 'Golden', day())));
      expect(fetchSpy).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('renderDecisionCard OpenSkiMap facts', () => {
  const ID = '0018ac9167d2eb926dddd7c3e295025348af7ef3';
  const render = (resortOver) => {
    const container = document.createElement('div');
    document.body.append(container);
    const row = makeRow('a', 'Nordkette', day());
    row.resort = { ...row.resort, ...resortOver };
    renderDecisionCard(container, state({ rows: [row], selectedResortId: row.resort.id }), {});
    return container;
  };

  it('shows country, lift and run counts and link after the location line; title stays plain', () => {
    const c = render({ source: 'openskimap', id: ID, country: 'AT', lifts: 12, runs: 34 });
    const title = c.querySelector('#decision-title');
    const facts = c.querySelector('[data-testid="resort-facts"]');
    expect(facts.parentElement).toBe(title.parentElement);
    expect(facts.previousElementSibling).toBe(title.nextElementSibling);
    const text = facts.textContent;
    for (const t of ['Austria', '12 lifts', '34 runs', 'Lifts: ', 'Runs: ']) expect(text).toContain(t);
    expect(text.indexOf('Austria')).toBeLessThan(text.indexOf('12 lifts'));
    expect(text.indexOf('12 lifts')).toBeLessThan(text.indexOf('34 runs'));
    expect(facts.lastElementChild).toBe(facts.querySelector('a'));
    const link = facts.querySelector('a');
    expect(link.textContent).toBe('View on OpenSkiMap');
    expect(link.getAttribute('href')).toBe(`https://openskimap.org/?obj=${ID}`);
    expect(title.textContent).toBe('Nordkette');
    expect(title.querySelector('a')).toBeNull();
    expect(facts.parentElement.classList.contains('decision-verdict__name')).toBe(true);
    expect(link.classList.contains('link')).toBe(true);
    // The link sits on the white card: accent-ink must read there.
    expect(contrastRatio(PALETTE['accent-ink'], PALETTE.white)).toBeGreaterThanOrEqual(4.5);
  });

  it('decision card keeps zero and singular counts', () => {
    const c = render({ source: 'openskimap', id: ID, country: 'AT', lifts: 0, runs: 1 });
    const text = c.querySelector('[data-testid="resort-facts"]').textContent;
    expect(text).toContain('0 lifts');
    expect(text).toContain('1 run');
    expect(text).not.toMatch(/1 runs/);
  });

  it('decision card shows only the known count', () => {
    const c = render({ source: 'openskimap', id: ID, runs: 34 });
    const text = c.querySelector('[data-testid="resort-facts"]').textContent;
    expect(text).toContain('34 runs');
    expect(text).not.toContain('Lifts');
    expect(text).not.toContain('undefined');
  });

  const LONG_WORD = 'Tianhengshanbingxueyundongdashijie';
  const LONG_PLACE = 'Niseko, Donaudampfschifffahrtsgesellschaftskapitaen, Japan';
  const renderLongNames = (conditions = day()) => {
    const container = document.createElement('div');
    document.body.append(container);
    const row = makeRow('a', LONG_WORD, conditions);
    Object.assign(row.resort, {
      originalName: '中山峠スキー場',
      source: 'openskimap',
      id: ID,
      country: 'JP',
      lifts: 12,
      runs: 34,
    });
    const location = { label: LONG_PLACE, lat: 42.8, lon: 140.9 };
    renderDecisionCard(container, state({ rows: [row], selectedResortId: row.resort.id, location }), {});
    return container;
  };
  const pathToBanner = (title) => {
    const card = title.closest('.decision-card');
    const path = [title];
    while (path.at(-1) !== card) path.push(path.at(-1).parentElement);
    return path;
  };

  it('the name block wraps long unbroken names instead of clipping them', () => {
    const c = renderLongNames();
    const title = c.querySelector('#decision-title');
    const backing = title.closest('.decision-verdict__name');
    expect(backing).toBe(title.parentElement);
    expect([...backing.classList]).toContain('wrap-anywhere');
    const original = c.querySelector('[data-testid="original-name"]');
    const facts = c.querySelector('[data-testid="resort-facts"]');
    const where = [...c.querySelectorAll('p')].find((p) => p.textContent.includes(' from '));
    for (const line of [title, original, where, facts]) expect(backing.contains(line)).toBe(true);
    const classes = pathToBanner(title).flatMap((el) => [...el.classList]);
    expect(classes.filter((n) => /(^|:)(whitespace-nowrap|truncate|line-clamp-.+|text-ellipsis)$/.test(n))).toEqual([]);
    expect(title.textContent).toBe(LONG_WORD);
    expect(original.textContent).toBe('中山峠スキー場');
    expect(where.textContent).toContain(`from ${LONG_PLACE} · ${formatDayLabel(state().date)}`);
  });

  it('the name block has no fixed or max height and no clipping on the path to the title', () => {
    const c = renderLongNames(day({ snowfallCm: 35 }));
    expect(c.querySelector('[data-testid="powder-alarm"]')).not.toBeNull();
    const title = c.querySelector('#decision-title');
    const path = pathToBanner(title);
    expect(path.map((el) => el.className.split(' ')[0])).toEqual([
      't-xl',
      'decision-verdict__name',
      'decision-verdict',
      'card',
    ]);
    expect(path.flatMap((el) => [...el.classList]).filter((n) => /(^|:)overflow-(hidden|clip)$/.test(n))).toEqual([]);
    const fixedHeight = /^(?:[a-z0-9-]+:)*(?:h|max-h)-(?!full\b|auto\b|fit\b|min\b|max\b)[^\s]+$/;
    expect(path.flatMap((el) => [...el.classList]).filter((n) => fixedHeight.test(n))).toEqual([]);
    expect(path.flatMap((el) => [...el.classList]).filter((n) => /(^|:)(absolute|fixed)$/.test(n))).toEqual([]);
  });

  it('Overpass resort gets the map link and no counts', () => {
    const c = render({ source: 'osm', id: 'osm-way-1' });
    const facts = c.querySelector('[data-testid="resort-facts"]');
    expect(facts.querySelector('a').dataset.linkKind).toBe('map');
    expect(facts.textContent).not.toMatch(/\d+ (lifts?|runs?)|Country/);
  });

  it('omits the line when there is nothing to show', () => {
    const c = render({ lat: undefined, lon: undefined });
    expect(c.querySelector('[data-testid="resort-facts"]')).toBeNull();
  });
});

describe('renderDecisionCard directions and website links', () => {
  const POSITION = { lat: 47.29295, lon: 11.39104 };
  const WEBSITE = 'https://www.nordkette.com/';
  const DIRECTIONS = 'https://www.google.com/maps/dir/?api=1&destination=47.29295%2C11.39104';
  const resortRow = (resortOver, id = 'a') => {
    const row = makeRow(id, 'Nordkette', day());
    row.resort = { ...row.resort, ...resortOver };
    return row;
  };
  const render = (resortOver, stateOver = {}) => {
    const container = document.createElement('div');
    document.body.append(container);
    const row = resortRow(resortOver);
    renderDecisionCard(container, state({ rows: [row], selectedResortId: row.resort.id, ...stateOver }), {});
    return container;
  };
  const linkRow = (c) => c.querySelector('[data-testid="resort-links"]');
  const hrefs = (c) => [...linkRow(c).querySelectorAll('a')].map((a) => a.getAttribute('href'));

  it('shows Directions then Website as ghost buttons in the name block, right after the facts line', () => {
    const c = render({ ...POSITION, website: WEBSITE, source: 'openskimap', id: 'abc123', country: 'AT' });
    const links = linkRow(c);
    expect(links.parentElement.classList.contains('decision-verdict__name')).toBe(true);
    expect(links.previousElementSibling.dataset.testid).toBe('resort-facts');
    expect(links.nextElementSibling).toBeNull();
    const anchors = [...links.querySelectorAll('a')];
    expect(anchors.map((a) => a.dataset.testid)).toEqual(['directions-link', 'website-link']);
    expect(anchors.map((a) => a.textContent)).toEqual(['Directions', 'Website']);
    expect(hrefs(c)).toEqual([DIRECTIONS, WEBSITE]);
    for (const a of anchors) {
      expect(a.classList.contains('btn')).toBe(true);
      expect(a.classList.contains('btn--ghost')).toBe(true);
      expect(a.getAttribute('target')).toBe('_blank');
      expect(a.getAttribute('rel')).toBe('noopener noreferrer');
      expect(a.querySelector('svg').getAttribute('aria-hidden')).toBe('true');
    }
    expect(anchors.map((a) => a.getAttribute('aria-label'))).toEqual([
      'Directions to Nordkette on Google Maps (opens in a new tab)',
      'Website of Nordkette (opens in a new tab)',
    ]);
  });

  it.each([undefined, '', 'skimu.cz', 'javascript:alert(1)'])('has no Website link for website %j', (website) => {
    const c = render({ ...POSITION, website });
    expect(hrefs(c)).toEqual([DIRECTIONS]);
    expect(c.querySelector('a[href^="javascript:"]')).toBeNull();
  });

  it('gives an Overpass resort the Directions link', () => {
    const c = render({ ...POSITION, source: 'osm', id: 'osm-node-1' });
    expect(hrefs(c)).toEqual([DIRECTIONS]);
  });

  it('omits the row without coordinates or website and renders the rest', () => {
    const c = render({ lat: undefined, lon: undefined });
    expect(linkRow(c)).toBeNull();
    expect(c.querySelector('#decision-title')).not.toBeNull();
    expect(c.querySelector('[data-testid="verdict-word"]')).not.toBeNull();
  });

  it('puts the links last in the name block when there is no facts line', () => {
    const c = render({ lat: undefined, lon: undefined, website: WEBSITE });
    expect(c.querySelector('[data-testid="resort-facts"]')).toBeNull();
    expect(hrefs(c)).toEqual([WEBSITE]);
    expect(linkRow(c).parentElement.lastElementChild).toBe(linkRow(c));
  });

  it('never sends the searched location', () => {
    const c = render(POSITION, { location: { label: 'Home', lat: 48.137, lon: 11.575 } });
    expect(hrefs(c)[0]).toBe(DIRECTIONS);
    expect(hrefs(c)[0]).not.toMatch(/origin|48\.137|11\.575/);
  });

  it('keeps the links out of the banner facts line', () => {
    const c = render({ ...POSITION, website: WEBSITE });
    const facts = c.querySelector('[data-testid="resort-facts"]');
    expect(facts.lastElementChild.dataset.testid).toBe('openskimap-link');
    expect(facts.querySelectorAll('a')).toHaveLength(1);
  });

  it('updates the links when another resort is selected', () => {
    const container = document.createElement('div');
    document.body.append(container);
    const rows = [
      resortRow({ ...POSITION, website: WEBSITE }, 'a'),
      resortRow({ lat: 46, lon: 10, website: 'https://b.example/' }, 'b'),
    ];
    renderDecisionCard(container, state({ rows, selectedResortId: 'a' }), {});
    renderDecisionCard(container, state({ rows, selectedResortId: 'b' }), {});
    expect(hrefs(container)).toEqual([
      'https://www.google.com/maps/dir/?api=1&destination=46%2C10',
      'https://b.example/',
    ]);
  });
});

describe('forecast elevation text', () => {
  it('groups whole metres', () => {
    expect(fmtMetres(1568)).toBe('1,568 m');
    expect(fmtMetres(867.4)).toBe('867 m');
  });

  it('is null without an elevation', () => {
    expect(fmtForecastElevation(null)).toBeNull();
    expect(fmtForecastElevation(undefined)).toBeNull();
  });
});
