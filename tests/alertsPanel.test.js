// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import { renderAlerts, renderRoadAlerts, ALERT_LEVEL_STYLES } from '../src/ui/alerts.js';
import { assessRoadSafety } from '../src/lib/roadSafety.js';
import { collectAlerts, evaluateConditions } from '../src/lib/decision.js';

const windy = {
  date: '2026-12-15',
  temperatureC: -5,
  snowfallCm: 5,
  windKmh: 55,
  visibilityM: 10000,
  rainMmH: 0,
  precipitationMm: 0,
  snowDepthCm: 80,
};

describe('renderAlerts', () => {
  let container;
  beforeEach(() => {
    document.body.innerHTML = '';
    container = document.createElement('section');
    document.body.append(container);
  });

  it('leaves the container hidden for an empty list', () => {
    renderAlerts(container, []);
    expect(container.hidden).toBe(true);
    expect(container.textContent).toBe('');
  });

  it('shows a visible role="alert" panel for a wind-55 NO-GO', () => {
    const alerts = collectAlerts([{ resort: { id: 'r1', name: 'Nordkette' }, decision: evaluateConditions(windy) }]);
    renderAlerts(container, alerts);
    expect(container.hidden).toBe(false);
    const panel = container.querySelector('[role="alert"]');
    expect(panel).not.toBeNull();
    expect(panel.textContent).toContain('Nordkette');
    expect(panel.textContent.toLowerCase()).toContain('wind');
  });

  it('hides again when the alerts clear', () => {
    const alerts = collectAlerts([{ resort: { id: 'r1', name: 'Nordkette' }, decision: evaluateConditions(windy) }]);
    renderAlerts(container, alerts);
    renderAlerts(container, []);
    expect(container.hidden).toBe(true);
  });

  it('renders resort names as text, not HTML', () => {
    const alerts = collectAlerts([
      { resort: { id: 'x', name: '<img src=x onerror=alert(1)>' }, decision: evaluateConditions(windy) },
    ]);
    renderAlerts(container, alerts);
    expect(container.querySelector('img')).toBeNull();
  });

  it('each alert banner shows "Danger" / "Warning" text and an SVG icon', () => {
    const rows = [
      { resort: { id: 'r1', name: 'Nordkette' }, decision: evaluateConditions({ ...windy, snowfallCm: 1 }) },
      {
        resort: { id: 'r2', name: 'Axamer Lizum' },
        decision: evaluateConditions({ ...windy, windKmh: 10, snowfallCm: 35 }),
      },
    ];
    renderAlerts(container, collectAlerts(rows));
    const panel = container.querySelector('[role="alert"]');
    expect(panel.querySelector('h2').textContent).toBe('Severe weather alerts (2, 1 danger)');
    expect(panel.querySelector('h2 svg')).not.toBeNull();
    const items = [...panel.querySelectorAll('li')];
    expect(items).toHaveLength(2);
    expect(items[0].textContent).toContain('Danger');
    expect(items[0].textContent).toContain('Nordkette');
    expect(items[0].className).toContain('alert--danger');
    expect(items[1].textContent).toContain('Warning');
    expect(items[1].className).toContain('alert--warning');
    for (const li of items) expect(li.querySelector('svg').getAttribute('aria-hidden')).toBe('true');
  });
});

describe('renderRoadAlerts', () => {
  let container;
  beforeEach(() => {
    document.body.innerHTML = '';
    container = document.createElement('section');
    document.body.append(container);
  });

  const time = Array.from({ length: 24 }, (_, i) => `2026-12-15T${String(i).padStart(2, '0')}:00`);
  const road = assessRoadSafety(
    {
      hourly: {
        time,
        temperature_2m: time.map(() => -1),
        rain: time.map((_, i) => (i === 6 ? 0.4 : 0)),
        snowfall: time.map((_, i) => (i === 8 ? 22 : 0)),
        weather_code: time.map(() => 3),
      },
    },
    '2026-12-15',
  );

  it('renders a black-ice and a chains banner as urgent role=alert banners', () => {
    renderRoadAlerts(container, road);
    expect(container.hidden).toBe(false);
    const banners = [...container.querySelectorAll('[data-testid="road-alert"][role="alert"]')];
    expect(banners.map((b) => b.dataset.code)).toEqual(['ROAD_BLACK_ICE', 'ROAD_SNOW_CHAINS']);
    expect(banners[0].textContent).toContain('HIGH RISK OF BLACK ICE');
    expect(banners[0].textContent).toContain('Danger');
    expect(banners[0].className).toContain(ALERT_LEVEL_STYLES.danger.banner);
    expect(banners[0].className).toContain('alert');
    expect(banners[0].querySelector('.alert__body > .alert__title .alert__level').textContent).toBe('Danger');
    expect(banners[0].querySelector('.alert__text').textContent).toContain('check road reports for your route');
    expect(banners[1].textContent).toContain('SNOW CHAINS RECOMMENDED');
    expect(banners[1].textContent).toContain('Warning');
    for (const b of banners) {
      expect(b.textContent).toContain('check road reports for your route');
      expect(b.querySelector('svg').getAttribute('aria-hidden')).toBe('true');
    }
  });

  it('null road or no alerts → hidden and empty', () => {
    renderRoadAlerts(container, road);
    renderRoadAlerts(container, null);
    expect(container.hidden).toBe(true);
    expect(container.textContent).toBe('');
    renderRoadAlerts(container, { ...road, alerts: [] });
    expect(container.hidden).toBe(true);
  });

  it('exports the shared level styles', () => {
    expect(Object.keys(ALERT_LEVEL_STYLES)).toEqual(['danger', 'warning']);
    expect(ALERT_LEVEL_STYLES.danger.word).toBe('Danger');
    expect(ALERT_LEVEL_STYLES.danger.banner).toBe('alert alert--danger');
    expect(ALERT_LEVEL_STYLES.warning.banner).toBe('alert alert--warning');
    expect(ALERT_LEVEL_STYLES.warning.pill).toBe('alert__level');
  });
});
