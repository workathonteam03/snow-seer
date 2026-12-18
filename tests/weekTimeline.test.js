// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { renderWeekTimeline } from '../src/ui/weekTimeline.js';
import { renderResortCards } from '../src/ui/resortList.js';
import { findGoldenDay } from '../src/lib/goldenDay.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const LOADING = { location: false, resorts: false, weather: false, geocode: false };
const DATES = ['2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20', '2026-12-21'];
const STATUSES = ['GO', 'NO-GO', 'CAUTION', 'GO', 'UNKNOWN', 'CAUTION', 'GO'];
const SCORES = [82, 40, 70, 95, null, 60, 77];
const week = DATES.map((date, i) => ({
  date,
  status: STATUSES[i],
  score: SCORES[i],
  snowfallCm: i === 3 ? 18 : 2,
  windKmh: 10,
  powderAlarm: i === 3,
}));
const row = (over = {}) => ({
  resort: { id: 'r', name: 'Nordkette', distanceKm: 5 },
  conditions: null,
  decision: { status: 'GO', level: 'intermediate', reasons: [], alerts: [] },
  score: 82,
  powderAlarm: false,
  week,
  goldenDay: findGoldenDay(week),
  ...over,
});
// A missing location now means "no location yet", so the default state carries one.
const state = (over = {}) => ({
  rows: [row()],
  location: { label: 'X', lat: 0, lon: 0 },
  selectedResortId: 'r',
  date: '2026-12-15',
  loading: LOADING,
  compareIds: [],
  ...over,
});

describe('renderWeekTimeline', () => {
  let container;
  let handlers;
  beforeEach(() => {
    document.body.innerHTML = '';
    container = document.createElement('section');
    document.body.append(container);
    handlers = { onDate: vi.fn() };
  });

  it('renders 7 day buttons with day labels, status words and scores', () => {
    renderWeekTimeline(container, state(), handlers);
    expect(container.hidden).toBe(false);
    const h2 = container.querySelector('h2');
    expect(h2.textContent).toBe('7-day outlook');
    expect(h2.classList.contains('card-title')).toBe(true);
    expect(h2.nextElementSibling.textContent).toBe('Match Score for Intermediate');
    expect(h2.closest('header').classList.contains('week__head')).toBe(true);
    expect(container.firstElementChild.classList.contains('week')).toBe(true);
    const buttons = [...container.querySelectorAll('ol li > button[data-date]')];
    expect(buttons).toHaveLength(7);
    expect(buttons[0].textContent).toContain('Tue 15 Dec');
    expect(buttons[0].textContent).toContain('GO');
    expect(buttons[0].textContent).toContain('82/100');
    expect(buttons[1].textContent).toContain('NO-GO');
    expect(buttons[4].textContent).toContain('UNKNOWN');
    expect(buttons[4].textContent).toContain('—');
    for (const b of buttons) expect(b.querySelector('svg')).not.toBeNull();
  });

  it('each day shows its Match Score for screen readers, and its snow with an icon', () => {
    renderWeekTimeline(container, state(), handlers);
    const buttons = [...container.querySelectorAll('button[data-date]')];
    const score = buttons[0].querySelector('.t-lg.num');
    expect(score.querySelector('.sr-only').textContent).toBe('Match Score ');
    expect(score.textContent).toBe('Match Score 82/100');
    expect(score.querySelector('.t-xs.muted').textContent).toBe('/100');
    expect(buttons[4].querySelector('.t-lg.num').textContent).toBe('Match Score —');
    const snow = buttons[0].querySelector('.week-day__snow');
    expect(snow.textContent).toBe('2 cm fresh snow');
    expect(snow.querySelector('svg').getAttribute('aria-hidden')).toBe('true');
    expect(buttons[3].querySelector('.week-day__snow').textContent).toBe('18 cm fresh snow');
  });

  it('names each day relative to today: Today, Tomorrow, In N days', () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date(2026, 11, 15, 12));
      renderWeekTimeline(container, state(), handlers);
      const when = [...container.querySelectorAll('button[data-date] .week-day__when')];
      expect(when.map((w) => w.firstElementChild.textContent)).toEqual([
        'Tue 15 Dec',
        'Wed 16 Dec',
        'Thu 17 Dec',
        'Fri 18 Dec',
        'Sat 19 Dec',
        'Sun 20 Dec',
        'Mon 21 Dec',
      ]);
      expect(when.map((w) => w.lastElementChild.textContent)).toEqual([
        'Today',
        'Tomorrow',
        'In 2 days',
        'In 3 days',
        'In 4 days',
        'In 5 days',
        'In 6 days',
      ]);
      expect(when[0].firstElementChild.className).toContain('font-bold');
      expect(when[0].lastElementChild.classList.contains('muted')).toBe(true);
      vi.setSystemTime(new Date(2026, 11, 18, 12));
      renderWeekTimeline(container, state(), handlers);
      const later = [...container.querySelectorAll('button[data-date] .week-day__when')];
      // Past days and days beyond a week carry no relative label.
      expect(later.map((w) => w.children.length)).toEqual([1, 1, 1, 2, 2, 2, 2]);
    } finally {
      vi.useRealTimers();
    }
  });

  it('draws an SVG score trend with an accessible label, broken at missing scores', () => {
    renderWeekTimeline(container, state(), handlers);
    const svg = container.querySelector('svg[data-testid="score-trend"]');
    expect(svg.namespaceURI).toBe(SVG_NS);
    expect(svg.getAttribute('role')).toBe('img');
    expect(svg.getAttribute('viewBox')).toBe('0 0 700 60');
    expect(svg.getAttribute('preserveAspectRatio')).toBe('none');
    expect(svg.getAttribute('aria-label')).toBe(
      'Match Score trend: Tue 15 Dec 82, Wed 16 Dec 40, Thu 17 Dec 70, Fri 18 Dec 95, Sat 19 Dec no data, Sun 20 Dec 60, Mon 21 Dec 77',
    );
    const lines = [...svg.querySelectorAll('polyline')];
    expect(lines).toHaveLength(2);
    expect(lines[0].getAttribute('points')).toBe('50,14 150,35 250,20 350,7.5');
    expect(lines[1].getAttribute('points')).toBe('550,25 650,16.5');
    for (const line of lines) expect(line.getAttribute('vector-effect')).toBe('non-scaling-stroke');
  });

  it('the trend line and the day strip share one horizontal scroller', () => {
    renderWeekTimeline(container, state(), handlers);
    const scrollers = [...container.querySelectorAll('[class*="overflow-x-auto"]')];
    expect(scrollers).toHaveLength(1);
    const [scroller] = scrollers;
    expect(scroller.dataset.testid).toBe('week-scroller');
    expect(scroller.querySelector('svg[data-testid="score-trend"]')).not.toBeNull();
    expect(scroller.querySelector('ol')).not.toBeNull();
    expect(container.querySelector('[class*="min-w-[56rem]"]')).toBeNull();
  });

  it('each trend point sits at its day column centre: equal columns, the svg as wide as the track', () => {
    renderWeekTimeline(container, state(), handlers);
    const buttons = [...container.querySelectorAll('button[data-date]')];
    // The columns are equal (1fr with one minimum), so column i is 100 units wide in a 700 unit viewBox.
    for (const b of buttons) {
      expect(b.classList.contains('week-day')).toBe(true);
      expect(b.classList.contains('w-32')).toBe(false);
    }
    const track = container.querySelector('.week__track');
    expect(track.getAttribute('style')).toMatch(/--week-days:\s*7/);
    expect(track.querySelector('ol.week__days')).not.toBeNull();
    const svg = track.querySelector('svg[data-testid="score-trend"]');
    expect(svg.parentElement).toBe(track);
    expect(svg.classList.contains('week__trend')).toBe(true);
    expect(svg.getAttribute('style')).toBeNull();
    expect(svg.getAttribute('viewBox')).toBe(`0 0 ${7 * 100} 60`);
    const xs = [...svg.querySelectorAll('polyline')].flatMap((l) =>
      l
        .getAttribute('points')
        .split(' ')
        .map((p) => Number(p.split(',')[0])),
    );
    const centres = week
      .map((d) => buttons.findIndex((b) => b.dataset.date === d.date))
      .filter((i) => week[i].score !== null)
      .map((i) => 50 + i * 100);
    expect(xs).toEqual(centres);
  });

  it('the trend width follows the number of days', () => {
    const short = week.slice(0, 3);
    renderWeekTimeline(container, state({ rows: [row({ week: short, goldenDay: null })] }), handlers);
    const svg = container.querySelector('svg[data-testid="score-trend"]');
    expect(svg.getAttribute('viewBox')).toBe('0 0 300 60');
    expect(container.querySelector('.week__track').getAttribute('style')).toMatch(/--week-days:\s*3/);
    const xs = svg
      .querySelector('polyline')
      .getAttribute('points')
      .split(' ')
      .map((p) => Number(p.split(',')[0]));
    expect(xs).toEqual([50, 150, 250]);
  });

  it('marks exactly one GOLDEN SKI DAY on row.goldenDay', () => {
    renderWeekTimeline(container, state(), handlers);
    const ribbons = container.querySelectorAll('[data-testid="golden-day"]');
    expect(ribbons).toHaveLength(1);
    expect(ribbons[0].textContent).toBe('GOLDEN SKI DAY \u{1F3C6}');
    expect(ribbons[0].closest('button').dataset.date).toBe('2026-12-18');
    expect(container.querySelectorAll('[data-testid="powder-alarm"]')).toHaveLength(1);
  });

  it('the golden ribbon is the first child of its day button, the full-width top of the tile', () => {
    renderWeekTimeline(container, state(), handlers);
    const ribbon = container.querySelector('[data-testid="golden-day"]');
    const button = ribbon.closest('button');
    expect(button.firstElementChild).toBe(ribbon);
    expect([...ribbon.classList]).toEqual(expect.arrayContaining(['golden', 'week-day__ribbon']));
    expect(button.classList.contains('week-day--golden')).toBe(true);
    expect(container.querySelectorAll('.week-day--golden')).toHaveLength(1);
  });

  it('the powder pill can wrap inside its tile: the nowrap pill is about 145 px and would spill over the border', () => {
    renderWeekTimeline(container, state(), handlers);
    const pill = container.querySelector('[data-testid="powder-alarm"]');
    expect(pill.closest('button').classList.contains('week-day')).toBe(true);
    for (const name of ['max-w-full', 'whitespace-normal', 'px-2'])
      expect(pill.classList.contains(name), name).toBe(true);
  });

  it('ribbon date equals the list label date', () => {
    renderWeekTimeline(container, state(), handlers);
    const list = document.createElement('ol');
    renderResortCards(list, state(), { resortHref: (id) => '#/resort/' + id, onToggleCompare: vi.fn() });
    const ribbonButton = container.querySelector('[data-testid="golden-day"]').closest('button');
    expect(ribbonButton.textContent).toContain('Fri 18 Dec');
    expect(list.textContent).toContain('Golden ski day Fri 18 Dec');
  });

  it('says so when there is no golden day', () => {
    renderWeekTimeline(container, state({ rows: [row({ goldenDay: null })] }), handlers);
    expect(container.querySelector('[data-testid="golden-day"]')).toBeNull();
    expect(container.textContent).toContain('No golden ski day this week');
  });

  it('clicking a day calls onDate with its date; aria-pressed marks state.date', () => {
    renderWeekTimeline(container, state({ date: '2026-12-17' }), handlers);
    const buttons = [...container.querySelectorAll('button[data-date]')];
    expect(buttons.filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.dataset.date)).toEqual([
      '2026-12-17',
    ]);
    buttons[5].click();
    expect(handlers.onDate).toHaveBeenCalledWith('2026-12-20');
  });

  it('no selected row or an empty week → hidden', () => {
    renderWeekTimeline(container, state(), handlers);
    renderWeekTimeline(container, state({ selectedResortId: null }), handlers);
    expect(container.hidden).toBe(true);
    expect(container.textContent).toBe('');
    renderWeekTimeline(container, state({ rows: [row({ week: [], goldenDay: null })] }), handlers);
    expect(container.hidden).toBe(true);
  });
});
