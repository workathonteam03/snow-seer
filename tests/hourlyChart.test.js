// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { hourlyChart, CHART_COLORS, panelScale, panelSummary } from '../src/ui/hourlyChart.js';
import { deriveHourlyHint } from '../src/lib/hourlyHint.js';
import { PALETTE, contrastRatio } from '../src/ui/palette.js';
import { SKIER_PROFILES } from '../src/lib/decision.js';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { classContrast } from './helpers/contrast.js';

const css = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'style.css'), 'utf8');

const SVG_NS = 'http://www.w3.org/2000/svg';
const HOURS = [8, 9, 10, 11, 12, 13, 14, 15, 16, 17];
const KEY = { temp: 'temperatureC', snow: 'snowfallCm', wind: 'windKmh', vis: 'visibilityM' };

function hours(over = {}) {
  return HOURS.map((hour, i) => {
    const s = {
      hour,
      time: `2026-12-15T${String(hour).padStart(2, '0')}:00`,
      temperatureC: -5,
      snowfallCm: 0.5,
      windKmh: 10,
      visibilityM: 8000,
    };
    for (const [k, v] of Object.entries(over)) s[KEY[k]] = Array.isArray(v) ? v[i] : v(hour);
    return s;
  });
}
const withNull = (key, hour) => (h) => (h === hour ? null : hours()[h - 8][KEY[key]]);

function render(data = hours(), opts = {}) {
  const level = opts.level ?? 'intermediate';
  const hint = opts.hint ?? deriveHourlyHint(data, level);
  const el = hourlyChart(data, { level, hint, ...opts });
  document.body.replaceChildren(el);
  return { el, hint, svg: el.querySelector('[data-testid="hourly-svg"]') };
}
const q = (el, sel) => el.querySelector(sel);
const key = (svg, k) => {
  const ev = new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true });
  svg.dispatchEvent(ev);
  return ev;
};
const tooltip = (el) => q(el, '[data-testid="hourly-tooltip"]');
const crosshair = (el) => q(el, '[data-testid="crosshair"]');

beforeEach(() => {
  document.body.innerHTML = '';
});

describe('hourlyChart', () => {
  it('structure: svg in the SVG namespace, role img, focusable, labelled with the hint', () => {
    const { el, svg, hint } = render();
    expect(el.tagName).toBe('FIGURE');
    expect(el.dataset.testid).toBe('hourly-chart');
    expect(svg.namespaceURI).toBe(SVG_NS);
    expect(svg.getAttribute('role')).toBe('img');
    expect(svg.getAttribute('tabindex')).toBe('0');
    expect(svg.getAttribute('viewBox')).toBeNull();
    expect(svg.getAttribute('width')).toBe('100%');
    expect(Number(svg.getAttribute('height'))).toBeGreaterThan(0);
    const scrollers = [...el.querySelectorAll('.overflow-x-auto')];
    expect(scrollers.map((n) => n.dataset.testid)).toEqual(['hourly-table-scroll']);
    expect(svg.closest('.overflow-x-auto')).toBeNull();
    expect(el.querySelector('[class*="min-w-"]')).toBeNull();
    expect(svg.getAttribute('aria-label')).toContain('Wind');
    expect(svg.getAttribute('aria-label')).toContain(hint.text);
    expect(svg.getAttribute('aria-label')).toContain('arrow keys');
    const captionId = svg.getAttribute('aria-describedby');
    expect(document.getElementById(captionId).tagName).toBe('CAPTION');
    expect(el.textContent).toContain('Hour by hour');
    expect(el.textContent).toContain('08:00–17:00 local time · limits for Intermediate');
    const live = q(el, '[data-testid="hourly-live"]');
    expect(live.getAttribute('role')).toBe('status');
    expect(live.getAttribute('aria-live')).toBe('polite');
    expect(tooltip(el).hidden).toBe(true);
    expect(tooltip(el).getAttribute('aria-hidden')).toBe('true');
  });

  it('four panels share one axis labelled 08 to 17', () => {
    const { svg } = render();
    expect([...svg.querySelectorAll('g[data-panel]')].map((g) => g.dataset.panel)).toEqual([
      'temperature',
      'snow',
      'wind',
      'visibility',
    ]);
    expect([...svg.querySelectorAll('[data-axis="x"] text')].map((t) => t.textContent)).toEqual([
      '08',
      '09',
      '10',
      '11',
      '12',
      '13',
      '14',
      '15',
      '16',
      '17',
    ]);
    const labels = [
      ...svg.querySelectorAll('g[data-panel] text[data-role="panel-header"] tspan[data-role="panel-label"]'),
    ].map((t) => t.textContent);
    expect(labels).toEqual(['Temperature', 'Snowfall', 'Wind', 'Visibility']);
    expect(svg.querySelectorAll('rect[data-role="card"]')).toHaveLength(4);
    expect(svg.querySelectorAll('tspan[data-role="panel-summary"]')).toHaveLength(4);
    const cards = [...svg.querySelectorAll('rect[data-role="card"]')].map((r) => ({
      y: Number(r.getAttribute('y')),
      h: Number(r.getAttribute('height')),
    }));
    for (let k = 1; k < cards.length; k += 1)
      expect(cards[k - 1].y + cards[k - 1].h + 8).toBeLessThanOrEqual(cards[k].y);
    expect(svg.querySelectorAll('rect[data-col]')).toHaveLength(10);
  });

  it('is a flush section of the decision card: no padding box and a large "Hour by hour" title', () => {
    const { el } = render();
    expect(el.classList.contains('p-3')).toBe(false);
    expect([...el.classList]).toEqual(expect.arrayContaining(['hourly-chart', 'chart-panel']));
    const head = el.querySelector('figcaption');
    expect([...head.classList]).toEqual(
      expect.arrayContaining(['flex', 'flex-wrap', 'items-baseline', 'justify-between']),
    );
    const title = head.querySelector('h3');
    expect(title.textContent).toBe('Hour by hour');
    expect(title.classList.contains('t-lg')).toBe(true);
    expect(head.querySelector('.chip').textContent).toBe('Intermediate');
  });

  it('the four panel cards have 8 px corners, collapsed or not', () => {
    const { svg } = render();
    const radii = [...svg.querySelectorAll('rect[data-role="card"]')].map((r) => r.getAttribute('rx'));
    expect(radii).toEqual(['8', '8', '8', '8']);
    const quiet = render(hours({ snow: () => 0 })).svg;
    expect(quiet.querySelector('g[data-panel="snow"]').dataset.collapsed).toBe('true');
    expect([...quiet.querySelectorAll('rect[data-role="card"]')].map((r) => r.getAttribute('rx'))).toEqual([
      '8',
      '8',
      '8',
      '8',
    ]);
  });

  it('snow bars: one per finite hour, none for a null hour', () => {
    const { svg } = render(hours({ snow: withNull('snow', 12) }));
    const bars = svg.querySelectorAll('g[data-panel="snow"] rect[data-hour]');
    expect(bars).toHaveLength(9);
    expect(svg.querySelector('g[data-panel="snow"] rect[data-hour="12"]')).toBeNull();
  });

  it('gaps: a null splits the polyline, a lone hour is a dot, the table shows an em dash', () => {
    const { el, svg } = render(hours({ wind: withNull('wind', 12) }));
    expect(svg.querySelectorAll('g[data-panel="wind"] polyline')).toHaveLength(2);
    expect(svg.querySelector('g[data-panel="wind"] circle[data-hour="12"]')).toBeNull();
    expect(svg.querySelector('g[data-panel="wind"] [data-nodata="12"]')).not.toBeNull();
    const row12 = [...el.querySelectorAll('tbody tr')].find((tr) => tr.querySelector('th').textContent === '12:00');
    const windCell = row12.querySelectorAll('td')[2];
    expect(windCell.textContent).toBe('—');

    const lone = render(hours({ temp: (h) => (h === 10 ? -3 : null) }));
    expect(lone.svg.querySelectorAll('g[data-panel="temperature"] polyline')).toHaveLength(0);
    expect(lone.svg.querySelectorAll('g[data-panel="temperature"] circle[data-hour]')).toHaveLength(1);
  });

  it('visibility above 10 km is clamped on the chart; the table shows the real km', () => {
    const { el, svg } = render(hours({ vis: () => 24000 }));
    const top = svg.querySelector('g[data-panel="visibility"] text[data-role="max"]');
    expect(top.textContent).toBe('10+');
    const dots = [...svg.querySelectorAll('g[data-panel="visibility"] circle[data-hour]')];
    const capY = Number(top.dataset.y);
    for (const d of dots) expect(Number(d.getAttribute('cy'))).toBeCloseTo(capY);
    expect(el.querySelector('tbody tr').querySelectorAll('td')[3].textContent).toBe('24.0');
  });

  it('threshold legends follow the level; lines are drawn only near the data', () => {
    const inter = render().svg;
    expect(inter.querySelector('[data-threshold="caution"]').dataset.value).toBe('30');
    expect(inter.querySelector('[data-threshold="nogo"]').dataset.value).toBe('50');
    expect(inter.querySelector('[data-threshold="lowvis"]').dataset.value).toBe('1000');
    expect(inter.querySelector('[data-threshold="caution"]').textContent).toContain('caution 30');
    expect(inter.querySelector('[data-threshold="nogo"]').textContent).toContain('limit 50');
    expect(inter.querySelector('[data-threshold-line="caution"]')).toBeNull();
    expect(inter.querySelector('[data-threshold-line="lowvis"]')).not.toBeNull();

    const { el, svg } = render(hours(), { level: 'beginner' });
    expect(svg.querySelector('[data-threshold="caution"]').dataset.value).toBe('20');
    expect(svg.querySelector('[data-threshold="nogo"]').dataset.value).toBe('35');
    expect(el.textContent).toContain('limits for Beginner');
  });

  it('far thresholds stay in the header', () => {
    const { svg } = render(hours({ wind: (h) => 3 + (h % 3) }));
    const wind = svg.querySelector('g[data-panel="wind"]');
    expect(wind.querySelector('[data-threshold-line]')).toBeNull();
    expect(wind.querySelector('[data-shade]')).toBeNull();
    expect(wind.querySelector('[data-threshold="caution"]').textContent).toBe('caution 30');
    expect(wind.querySelector('[data-threshold="nogo"]').textContent).toBe('limit 50 km/h');
    expect(Number(wind.querySelector('text[data-role="max"]').textContent)).toBeLessThanOrEqual(10);
  });

  it('a near threshold is drawn as a dashed line without a label', () => {
    const { svg } = render(hours({ wind: (h) => (h >= 14 ? 25 : 10) }));
    const wind = svg.querySelector('g[data-panel="wind"]');
    const line = wind.querySelector('line[data-threshold-line="caution"]');
    expect(line.dataset.value).toBe('30');
    expect(line.getAttribute('stroke-dasharray')).toBeTruthy();
    expect(line.children).toHaveLength(0);
    expect(wind.querySelector('rect[data-shade="caution"]')).not.toBeNull();
    expect(wind.querySelector('[data-threshold-line="nogo"]')).toBeNull();
    expect(wind.querySelector('[data-threshold="nogo"]')).not.toBeNull();
  });

  it('draws the temperature no-go line only when it falls inside the y domain', () => {
    const calmTemp = render().svg.querySelector('g[data-panel="temperature"]');
    expect(calmTemp.querySelector('[data-threshold-line="cold"]')).toBeNull();
    expect(calmTemp.querySelector('[data-band="ideal"]')).toBeNull();
    const cold = render(hours({ temp: (h) => (h < 12 ? -25 : -5) })).svg;
    expect(cold.querySelector('g[data-panel="temperature"] [data-threshold-line="cold"]').dataset.value).toBe('-20');
    expect(cold.querySelector('g[data-panel="temperature"] [data-band="ideal"]')).not.toBeNull();
  });

  it('hint text and marker', () => {
    const data = hours({ wind: (h) => (h >= 14 ? 35 : 10) });
    const { el, svg, hint } = render(data);
    expect(hint.hour).toBe(14);
    expect(q(el, '[data-testid="hourly-hint"]').textContent).toBe(hint.text);
    const marker = svg.querySelector('[data-testid="hint-marker"]');
    expect(marker.closest('g[data-panel]').dataset.panel).toBe('wind');
    expect(marker.dataset.hour).toBe('14');

    const calm = render(hours({ snow: () => 0 }));
    expect(calm.hint.hour).toBeNull();
    expect(calm.svg.querySelector('[data-testid="hint-marker"]')).toBeNull();
  });

  it('keyboard: focus, arrows, Home/End clamp, Escape; preventDefault, onActiveHour and live region', () => {
    const onActiveHour = vi.fn();
    const { el, svg } = render(hours({ wind: withNull('wind', 9) }), { onActiveHour });
    const live = q(el, '[data-testid="hourly-live"]');
    svg.focus();
    expect(document.activeElement).toBe(svg);
    expect(crosshair(el).dataset.hour).toBe('8');
    expect(onActiveHour).toHaveBeenLastCalledWith(8);

    const ev = key(svg, 'ArrowRight');
    expect(ev.defaultPrevented).toBe(true);
    expect(crosshair(el).dataset.hour).toBe('9');
    expect(onActiveHour).toHaveBeenLastCalledWith(9);
    expect(live.textContent).toContain('09:00');
    expect(live.textContent).toContain('wind no data');

    expect(key(svg, 'End').defaultPrevented).toBe(true);
    expect(crosshair(el).dataset.hour).toBe('17');
    key(svg, 'ArrowRight');
    expect(crosshair(el).dataset.hour).toBe('17');
    key(svg, 'ArrowLeft');
    expect(crosshair(el).dataset.hour).toBe('16');
    expect(key(svg, 'Home').defaultPrevented).toBe(true);
    expect(crosshair(el).dataset.hour).toBe('8');
    key(svg, 'ArrowLeft');
    expect(crosshair(el).dataset.hour).toBe('8');

    expect(key(svg, 'Escape').defaultPrevented).toBe(true);
    expect(crosshair(el)).toBeNull();
    expect(tooltip(el).hidden).toBe(true);
    expect(onActiveHour).toHaveBeenLastCalledWith(null);
    expect(key(svg, 'a').defaultPrevented).toBe(false);
  });

  it('hover: a column shows the crosshair and a tooltip with all four values; leaving hides them', () => {
    const onActiveHour = vi.fn();
    const { el, svg } = render(hours({ vis: withNull('vis', 13), temp: () => -4.25 }), { onActiveHour });
    const live = q(el, '[data-testid="hourly-live"]');
    svg.querySelector('rect[data-col="13"]').dispatchEvent(new Event('pointerenter'));
    expect(crosshair(el).dataset.hour).toBe('13');
    expect(tooltip(el).hidden).toBe(false);
    expect(tooltip(el).textContent).toBe('13:00 · -4.3 °C · snow 0.5 cm · wind 10 km/h · visibility no data');
    expect(svg.querySelectorAll('[data-active-dot]').length).toBeGreaterThanOrEqual(3);
    expect(live.textContent).toBe('');
    expect(onActiveHour).toHaveBeenLastCalledWith(13);

    svg.dispatchEvent(new Event('pointerleave'));
    expect(crosshair(el)).toBeNull();
    expect(tooltip(el).hidden).toBe(true);
    expect(onActiveHour).toHaveBeenLastCalledWith(null);

    svg.querySelector('rect[data-col="11"]').dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(crosshair(el).dataset.hour).toBe('11');
  });

  it('pointerleave keeps the hour while the svg has focus', () => {
    const { el, svg } = render();
    svg.focus();
    key(svg, 'ArrowRight');
    svg.dispatchEvent(new Event('pointerleave'));
    expect(crosshair(el).dataset.hour).toBe('9');
  });

  it('blur clears the hour once focus has left the chart', async () => {
    const onActiveHour = vi.fn();
    const { el, svg } = render(hours(), { onActiveHour });
    svg.focus();
    key(svg, 'ArrowRight');
    svg.blur();
    await Promise.resolve();
    expect(crosshair(el)).toBeNull();
    expect(tooltip(el).hidden).toBe(true);
    expect(onActiveHour).toHaveBeenLastCalledWith(null);
  });

  it('blur from removing the svg (card re-render) does not clear the carried hour', async () => {
    const onActiveHour = vi.fn();
    const { svg } = render(hours(), { onActiveHour });
    svg.focus();
    key(svg, 'ArrowRight');
    svg.dispatchEvent(new FocusEvent('blur'));
    document.body.replaceChildren();
    await Promise.resolve();
    expect(onActiveHour).toHaveBeenLastCalledWith(9);
  });

  it('the readout sits above the chart in flow and wraps', () => {
    const { el, svg } = render();
    const tip = tooltip(el);
    const slot = tip.closest('[data-testid="hourly-readout"]');
    expect(slot).not.toBeNull();
    expect(slot.compareDocumentPosition(svg) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(tip.className).not.toMatch(/absolute|whitespace-nowrap/);
    expect(el.textContent).not.toContain('Hover or tap an hour');
    expect(el.querySelector('[data-role="readout-placeholder"]')).toBeNull();
    expect(slot.textContent).toBe('');
    expect(tip.hidden).toBe(true);
    for (const hour of [8, 17]) {
      const active = render(hours(), { activeHour: hour });
      expect(tooltip(active.el).style.left).toBe('');
      expect(tooltip(active.el).style.right).toBe('');
      expect(tooltip(active.el).hidden).toBe(false);
    }
  });

  it('all-zero snowfall collapses to one row; the tooltip still reports 0', () => {
    const { el, svg } = render(hours({ snow: () => 0 }));
    const snow = svg.querySelector('g[data-panel="snow"]');
    expect(snow.dataset.collapsed).toBe('true');
    expect(snow.textContent).toContain('No snowfall expected');
    expect(snow.querySelector('rect[data-hour]')).toBeNull();
    expect(snow.querySelector('[data-role="max"]')).toBeNull();
    expect(Number(snow.querySelector('rect[data-role="card"]').getAttribute('height'))).toBeLessThanOrEqual(30);
    svg.querySelector('rect[data-col="13"]').dispatchEvent(new Event('pointerenter'));
    expect(tooltip(el).textContent).toContain('snow 0.0 cm');
    expect(svg.querySelector('[data-active-dot="snow"]')).toBeNull();
    expect(el.querySelector('tbody tr').querySelectorAll('td')[1].textContent).toBe('0.0');
  });

  it('snowfall with a null hour among zeros collapses with a note; all-null does not', () => {
    const mixed = render(hours({ snow: (h) => (h === 12 ? null : 0) })).svg.querySelector('g[data-panel="snow"]');
    expect(mixed.dataset.collapsed).toBe('true');
    expect(mixed.textContent).toContain('Some hours have no data');
    const none = render(hours({ snow: () => null })).svg.querySelector('g[data-panel="snow"]');
    expect(none.dataset.collapsed).toBeUndefined();
    expect(none.querySelectorAll('[data-nodata]')).toHaveLength(10);
  });

  it('activeHour option shows the crosshair at once without calling onActiveHour', () => {
    const onActiveHour = vi.fn();
    const { el } = render(hours(), { activeHour: 10, onActiveHour });
    expect(crosshair(el).dataset.hour).toBe('10');
    expect(tooltip(el).hidden).toBe(false);
    expect(onActiveHour).not.toHaveBeenCalled();
  });

  it('table sits in its own keyboard-reachable scroll region', () => {
    const { el, svg } = render();
    const details = q(el, '[data-testid="hourly-table-details"]');
    const scroll = q(details, '[data-testid="hourly-table-scroll"]');
    expect(scroll.parentElement).toBe(details);
    expect(scroll.classList.contains('overflow-x-auto')).toBe(true);
    expect(scroll.getAttribute('tabindex')).toBe('0');
    expect(scroll.getAttribute('role')).toBe('region');
    const captionId = scroll.getAttribute('aria-labelledby');
    expect(captionId).toBe(scroll.querySelector('caption').id);
    expect(captionId).toBe(svg.getAttribute('aria-describedby'));
    expect([...scroll.children].map((n) => n.tagName)).toEqual(['TABLE']);
  });

  it('y tick labels stay short on an extreme day', () => {
    const data = hours({
      temp: [-14.3, -13, -11, -9, -7, -5, -4, -3, -2.1, -3],
      snow: [0, 0.4, 1.2, 3.7, 2, 1, 0.5, 0, 0, 0],
      wind: [12, 15, 20, 28, 35, 48, 40, 30, 22, 18],
      vis: [300, 500, null, 2000, 4000, 6000, 8000, 12000, 10000, 9000],
    });
    const { svg } = render(data, { level: 'intermediate' });
    const labels = [...svg.querySelectorAll('text[data-role="min"], text[data-role="tick"], text[data-role="max"]')];
    expect(labels.length).toBeGreaterThan(0);
    expect(labels.map((t) => t.textContent).filter((t) => t.length > 3)).toEqual([]);
  });

  it('table: caption, column and row headers, 10 hours', () => {
    const { el } = render();
    const details = q(el, '[data-testid="hourly-table-details"]');
    expect(details.querySelector('summary').textContent).toBe('Show hourly table');
    // 44 px tap target through the line box; `flex` would make Chrome drop the native disclosure marker.
    const toggle = details.querySelector('summary').classList;
    expect(toggle.contains('leading-[2.75rem]')).toBe(true);
    expect(toggle.contains('flex')).toBe(false);
    expect([...details.querySelectorAll('thead th[scope="col"]')].map((t) => t.textContent)).toEqual([
      'Hour',
      'Temperature (°C)',
      'Snowfall (cm)',
      'Wind (km/h)',
      'Visibility (km)',
    ]);
    expect(details.querySelectorAll('tbody th[scope="row"]')).toHaveLength(10);
  });

  it('empty: null hours give the empty note, no svg, no table, no throw', () => {
    const el = hourlyChart(null, { level: 'intermediate', hint: deriveHourlyHint(null, 'intermediate') });
    expect(el.dataset.testid).toBe('hourly-chart');
    expect(el.querySelector('[data-testid="hourly-empty"]').textContent).toBe('No hourly forecast for this date.');
    expect(el.querySelector('svg[data-testid="hourly-svg"]')).toBeNull();
    expect(el.querySelector('table')).toBeNull();
    expect(el.textContent).toContain('Hour by hour');
  });

  it('an unknown level throws RangeError', () => {
    expect(() =>
      hourlyChart(hours(), { level: 'pro', hint: { factor: null, kind: 'calm', hour: null, text: '' } }),
    ).toThrow(RangeError);
  });

  it('colours meet contrast', () => {
    for (const c of [CHART_COLORS.line, CHART_COLORS.snow, CHART_COLORS.caution, CHART_COLORS.noGo]) {
      expect(contrastRatio(c, PALETTE.white)).toBeGreaterThanOrEqual(3);
      expect(contrastRatio(c, PALETTE['glacier-100'])).toBeGreaterThanOrEqual(3);
    }
    expect(contrastRatio(CHART_COLORS.axisText, '#ffffff')).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(CHART_COLORS.cautionText, '#ffffff')).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(CHART_COLORS.noGoText, '#ffffff')).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(PALETTE.ink, PALETTE.white)).toBeGreaterThanOrEqual(4.5);
    // The panels are glacier-50 grounds on the white card, so they read as panels; their text and marks must still read.
    expect(CHART_COLORS.card).toBe(PALETTE['glacier-50']);
    for (const c of [CHART_COLORS.line, CHART_COLORS.snow, CHART_COLORS.caution, CHART_COLORS.noGo]) {
      expect(contrastRatio(c, CHART_COLORS.card)).toBeGreaterThanOrEqual(3);
    }
    for (const c of [CHART_COLORS.axisText, CHART_COLORS.cautionText, CHART_COLORS.noGoText, PALETTE.ink]) {
      expect(contrastRatio(c, CHART_COLORS.card)).toBeGreaterThanOrEqual(4.5);
    }
    const { el } = render();
    const cls = tooltip(el).className;
    expect(cls.split(/\s+/)).toContain('chart-tip');
    expect(cls).not.toMatch(/\/\d+/);
    expect(classContrast(css, '.chart-tip')).toBeGreaterThanOrEqual(4.5);
    expect(q(el, '[data-testid="hourly-hint"]').className.split(/\s+/)).toContain('chart-hint');
    expect(classContrast(css, '.chart-hint')).toBeGreaterThanOrEqual(4.5);
    expect(el.className.split(/\s+/)).toEqual(expect.arrayContaining(['hourly-chart', 'chart-panel']));
  });
});

describe('panelScale / panelSummary', () => {
  const label = (t) => String(Math.round(t * 10) / 10);

  it('narrow-screen regression: the extreme day has no half-step tick', () => {
    const { ticks } = panelScale('temperature', [-14.3, -2.1], SKIER_PROFILES.intermediate);
    expect(ticks).not.toContain(-12.5);
    expect(Number.isInteger(ticks[1])).toBe(true);
    expect(ticks.map(label).filter((t) => t.length > 3)).toEqual([]);
  });

  it('middle tick is a whole step for every non-visibility panel', () => {
    const cases = [];
    for (let min = -40; min <= 15; min++)
      for (let span = 0; span <= 20; span++) cases.push(['temperature', [min, min + span]]);
    for (let max = 0; max <= 140; max++) cases.push(['wind', [max]]);
    for (let max = 0; max <= 12; max++) cases.push(['snow', [max]]);
    const bad = [];
    for (const [level, profile] of Object.entries(SKIER_PROFILES)) {
      for (const [panel, values] of cases) {
        const { lo, hi, ticks, lines } = panelScale(panel, values, profile);
        const whole = Number.isInteger(ticks[1]) || (lo === 0 && hi === 1);
        const short = ticks.every((t) => label(t).length <= 3);
        const spans = ticks[0] === lo && ticks[2] === hi;
        const inside = [...values, ...lines.map((l) => l.value)].every((v) => v >= lo && v <= hi);
        const zeroed = panel === 'temperature' || lo === 0;
        if (!(whole && short && spans && inside && zeroed)) bad.push({ level, panel, values, ticks });
      }
    }
    expect(bad.slice(0, 5)).toEqual([]);
  });

  const inter = SKIER_PROFILES.intermediate;
  const beginner = SKIER_PROFILES.beginner;
  const kinds = (sc) => sc.lines.map((l) => l.kind);

  it('far wind limits give no lines and a compact domain', () => {
    const sc = panelScale('wind', [3, 4, 5], inter);
    expect(sc.lines).toEqual([]);
    expect(sc.hi).toBe(10);
    expect(sc.lo).toBe(0);
  });

  it('a near wind limit is a line, a far one is not', () => {
    const sc = panelScale('wind', [10, 25], inter);
    expect(kinds(sc)).toEqual(['caution']);
    expect(sc.hi).toBeGreaterThanOrEqual(30);
  });

  it('temperature: uniform data has no band and no cold line; a wide span has both', () => {
    const calm = panelScale('temperature', [-5, -5], inter);
    expect(calm.band).toBeNull();
    expect(kinds(calm)).toEqual([]);
    const cold = panelScale('temperature', [-25, -5], inter);
    expect(kinds(cold)).toEqual(['cold']);
    expect(cold.band).not.toBeNull();
  });

  it('visibility always carries the low-visibility line on [0, 10]', () => {
    const sc = panelScale('visibility', [8, 9], inter);
    expect(kinds(sc)).toEqual(['lowvis']);
    expect([sc.lo, sc.hi]).toEqual([0, 10]);
  });

  it('ticks: three, spanning the domain, with every value and line inside it', () => {
    const cases = [
      ['temperature', [-25, -5]],
      ['temperature', [-5]],
      ['snow', [0, 1.2, 0.4]],
      ['snow', []],
      ['wind', [10, 25, 33]],
      ['wind', [0]],
      ['visibility', [0.4, 10]],
    ];
    for (const [panel, values] of cases) {
      const sc = panelScale(panel, values, beginner);
      expect(sc.ticks).toHaveLength(3);
      expect(sc.ticks[0]).toBe(sc.lo);
      expect(sc.ticks[2]).toBe(sc.hi);
      for (const v of values) expect(v >= sc.lo && v <= sc.hi).toBe(true);
      for (const l of sc.lines) expect(l.value >= sc.lo && l.value <= sc.hi).toBe(true);
    }
  });

  it('range strings', () => {
    expect(panelSummary('wind', [3, 5, 4], inter).range).toBe('3–5 km/h');
    expect(panelSummary('temperature', [-12, 4], inter).range).toBe('-12 to 4 °C');
    expect(panelSummary('temperature', [-5, -5], inter).range).toBe('-5 °C');
    expect(panelSummary('visibility', [400, 24000], inter).range).toBe('0.4–10+ km');
    expect(panelSummary('visibility', [null, null], inter).range).toBe('no data');
    expect(panelSummary('snow', [0, 1.2, 2.2], inter).range).toBe('max 2.2 cm/h · 3.4 cm');
  });

  it('legend kinds and values follow the level', () => {
    const wind = (p) => panelSummary('wind', [5], p).legend.map((l) => [l.kind, l.value]);
    expect(wind(inter)).toEqual([
      ['caution', 30],
      ['nogo', 50],
    ]);
    expect(wind(beginner)).toEqual([
      ['caution', 20],
      ['nogo', 35],
    ]);
    expect(panelSummary('temperature', [-5], inter).legend.map((l) => l.kind)).toEqual(['ideal', 'cold']);
    expect(panelSummary('visibility', [5000], inter).legend[0]).toMatchObject({ kind: 'lowvis', value: 1000 });
  });

  it('snow collapse rules', () => {
    expect(panelSummary('snow', [0, 0, 0], inter)).toMatchObject({
      collapsed: true,
      collapsedText: 'No snowfall expected',
    });
    const note = panelSummary('snow', [0, null, 0], inter);
    expect(note).toMatchObject({ collapsedText: 'No snowfall expected', collapsedNote: 'Some hours have no data' });
    expect(Math.max(note.collapsedText.length, note.collapsedNote.length)).toBeLessThanOrEqual(30);
    expect(panelSummary('snow', [null, null], inter).collapsed).toBe(false);
    expect(panelSummary('snow', [0, 0.2], inter).collapsed).toBe(false);
  });
});
