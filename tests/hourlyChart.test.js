// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { hourlyChart, CHART_COLORS } from '../src/ui/hourlyChart.js';
import { deriveHourlyHint } from '../src/lib/hourlyHint.js';
import { PALETTE, contrastRatio } from '../src/ui/palette.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const HOURS = [8, 9, 10, 11, 12, 13, 14, 15, 16, 17];
const KEY = { temp: 'temperatureC', snow: 'snowfallCm', wind: 'windKmh', vis: 'visibilityM' };

function hours(over = {}) {
  return HOURS.map((hour, i) => {
    const s = { hour, time: `2026-12-15T${String(hour).padStart(2, '0')}:00`, temperatureC: -5, snowfallCm: 0.5, windKmh: 10, visibilityM: 8000 };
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
    expect(svg.getAttribute('viewBox')).toMatch(/^0 0 640 \d+$/);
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
    expect([...svg.querySelectorAll('g[data-panel]')].map((g) => g.dataset.panel)).toEqual(['temperature', 'snow', 'wind', 'visibility']);
    expect([...svg.querySelectorAll('[data-axis="x"] text')].map((t) => t.textContent)).toEqual(['08', '09', '10', '11', '12', '13', '14', '15', '16', '17']);
    const labels = [...svg.querySelectorAll('g[data-panel] > text[data-role="panel-label"]')].map((t) => t.textContent);
    expect(labels).toEqual(['Temperature °C', 'Snowfall cm/h', 'Wind km/h', 'Visibility km']);
    expect(svg.querySelectorAll('rect[data-col]')).toHaveLength(10);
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
    expect(top.textContent).toBe('10+ km');
    const dots = [...svg.querySelectorAll('g[data-panel="visibility"] circle[data-hour]')];
    const capY = Number(top.dataset.y);
    for (const d of dots) expect(Number(d.getAttribute('cy'))).toBeCloseTo(capY);
    expect(el.querySelector('tbody tr').querySelectorAll('td')[3].textContent).toBe('24.0');
  });

  it('threshold lines follow the level', () => {
    const inter = render().svg;
    expect(inter.querySelector('[data-threshold="caution"]').dataset.value).toBe('30');
    expect(inter.querySelector('[data-threshold="nogo"]').dataset.value).toBe('50');
    expect(inter.querySelector('[data-threshold="lowvis"]').dataset.value).toBe('1000');
    expect(inter.querySelector('[data-threshold="caution"]').textContent).toContain('Intermediate caution 30');
    expect(inter.querySelector('[data-threshold="nogo"]').textContent).toContain('limit 50');

    const { el, svg } = render(hours(), { level: 'beginner' });
    expect(svg.querySelector('[data-threshold="caution"]').dataset.value).toBe('20');
    expect(svg.querySelector('[data-threshold="nogo"]').dataset.value).toBe('35');
    expect(el.textContent).toContain('limits for Beginner');
  });

  it('draws the temperature no-go line only when it falls inside the y domain', () => {
    expect(render().svg.querySelector('g[data-panel="temperature"] [data-threshold="cold"]')).toBeNull();
    const cold = render(hours({ temp: () => -25 })).svg;
    expect(cold.querySelector('g[data-panel="temperature"] [data-threshold="cold"]').dataset.value).toBe('-20');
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

  it('tooltip flips to the left side once the crosshair passes the middle (13:00 on)', () => {
    for (const hour of [8, 10, 12]) {
      const { el } = render(hours(), { activeHour: hour });
      expect(tooltip(el).style.left).toMatch(/%$/);
      expect(tooltip(el).style.right).toBe('');
    }
    for (const hour of [13, 14, 17]) {
      const { el } = render(hours(), { activeHour: hour });
      expect(tooltip(el).style.right).toMatch(/%$/);
      expect(tooltip(el).style.left).toBe('');
    }
  });

  it('activeHour option shows the crosshair at once without calling onActiveHour', () => {
    const onActiveHour = vi.fn();
    const { el } = render(hours(), { activeHour: 10, onActiveHour });
    expect(crosshair(el).dataset.hour).toBe('10');
    expect(tooltip(el).hidden).toBe(false);
    expect(onActiveHour).not.toHaveBeenCalled();
  });

  it('table: caption, column and row headers, 10 hours', () => {
    const { el } = render();
    const details = q(el, '[data-testid="hourly-table-details"]');
    expect(details.querySelector('summary').textContent).toBe('Show hourly table');
    expect([...details.querySelectorAll('thead th[scope="col"]')].map((t) => t.textContent)).toEqual(['Hour', 'Temperature (°C)', 'Snowfall (cm)', 'Wind (km/h)', 'Visibility (km)']);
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
    expect(() => hourlyChart(hours(), { level: 'pro', hint: { factor: null, kind: 'calm', hour: null, text: '' } })).toThrow(RangeError);
  });

  it('colours meet contrast', () => {
    for (const c of [CHART_COLORS.line, CHART_COLORS.snow, CHART_COLORS.caution, CHART_COLORS.noGo]) {
      expect(contrastRatio(c, '#ffffff')).toBeGreaterThanOrEqual(3);
    }
    expect(contrastRatio(CHART_COLORS.axisText, '#ffffff')).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(PALETTE.white, PALETTE['navy-900'])).toBeGreaterThanOrEqual(4.5);
    const { el } = render();
    const cls = tooltip(el).className;
    expect(cls).toMatch(/(^|\s)bg-navy-900(\s|$)/);
    expect(cls).toMatch(/(^|\s)text-white(\s|$)/);
    expect(cls).not.toMatch(/\/\d+/);
    expect(q(el, '[data-testid="hourly-hint"]').className).toMatch(/bg-ice-50 .*text-navy-900/);
  });
});
