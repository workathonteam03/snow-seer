// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { EMPTY_LOCATION_MESSAGE } from '../src/ui/emptyState.js';
import { renderDecisionCard } from '../src/ui/decisionCard.js';
import { renderWeekTimeline } from '../src/ui/weekTimeline.js';
import { renderResortCards } from '../src/ui/resortList.js';
import { renderTable } from '../src/ui/table.js';
import { renderSnowsureCard } from '../src/ui/snowsureCard.js';
import { renderAlerts, renderRoadAlerts } from '../src/ui/alerts.js';
import { renderSourcePill } from '../src/ui/sourceLabel.js';
import { initSidebar, renderSidebar } from '../src/ui/sidebar.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const html = readFileSync(join(root, 'index.html'), 'utf8');

const LOADING = { location: false, resorts: false, weather: false, snowsure: false, geocode: false };
const state = (over = {}) => ({
  location: null,
  locationPreview: null,
  geocodeError: null,
  geoHint: null,
  date: '2026-12-15',
  level: 'intermediate',
  resorts: [],
  resortSource: null,
  forecasts: null,
  rows: [],
  loading: LOADING,
  notices: [],
  weatherError: null,
  selectedResortId: null,
  compareIds: [],
  snowsure: null,
  ...over,
});

let realFetch;
beforeEach(() => {
  realFetch = globalThis.fetch;
  globalThis.fetch = vi.fn();
  document.body.innerHTML = '';
});
afterEach(() => {
  globalThis.fetch = realFetch;
});

describe('empty state with no location', () => {
  it('the decision card asks for a location and its button focuses the input', () => {
    const container = document.createElement('section');
    const onFocusLocation = vi.fn();
    renderDecisionCard(container, state(), { onFocusLocation });
    expect(container.textContent).toContain(EMPTY_LOCATION_MESSAGE);
    expect(container.querySelector('#decision-title').textContent).toBe('Your ski day');
    expect(container.querySelector('svg[data-testid="hourly-svg"]')).toBeNull();
    expect(container.textContent).not.toContain('Select a resort');
    const button = [...container.querySelectorAll('button')].find((b) => b.textContent.includes('Type a city'));
    button.click();
    expect(onFocusLocation).toHaveBeenCalledTimes(1);
  });

  it('the decision card shows "Finding your location…" while locating', () => {
    const container = document.createElement('section');
    renderDecisionCard(container, state({ loading: { ...LOADING, location: true } }), {});
    expect(container.textContent).toContain('Finding your location…');
    expect(container.querySelector('.spinner')).not.toBeNull();
  });

  it('with a location but no selected row (not loading), the decision card reads "Resort not found"', () => {
    const container = document.createElement('section');
    renderDecisionCard(container, state({ location: { label: 'X', lat: 1, lon: 1 } }), {});
    expect(container.textContent).toContain('Resort not found');
    expect(container.textContent).not.toContain(EMPTY_LOCATION_MESSAGE);
  });

  it('renders all panels with a null location and makes no fetch', () => {
    const s = state();
    const timeline = document.createElement('section');
    renderWeekTimeline(timeline, s, {});
    expect(timeline.hidden).toBe(true);

    const cards = document.createElement('ol');
    renderResortCards(cards, s, {});
    expect(cards.textContent).toBe('Enter a city or use your location to see resorts nearby.');
    const table = document.createElement('div');
    renderTable(table, s, {});
    expect(table.textContent).toBe('Enter a city or use your location to see resorts nearby.');

    const snowsure = document.createElement('section');
    renderSnowsureCard(snowsure, s);
    expect(snowsure.textContent).toContain("SnowSure explains a resort's conditions once you pick a location.");

    const alerts = document.createElement('section');
    renderAlerts(alerts, []);
    expect(alerts.hidden).toBe(true);
    const road = document.createElement('section');
    renderRoadAlerts(road, null);
    expect(road.hidden).toBe(true);
    const pill = document.createElement('span');
    renderSourcePill(pill, null, 0);
    expect(pill.hidden).toBe(true);

    document.documentElement.innerHTML = html.replace(/^<!doctype html>\s*/i, '').replace(/^<html[^>]*>|<\/html>\s*$/g, '');
    initSidebar({ onInput() {}, onCommit() {}, onGeolocate() {}, onDate() {}, onLevel() {}, onCompare() {} });
    renderSidebar(null, s, {});
    expect(document.getElementById('compare-button').disabled).toBe(true);
    expect(document.getElementById('current-location').textContent).toBe('');

    expect(globalThis.fetch).not.toHaveBeenCalled();
  });

  it('with a location and zero rows the lists keep "No resorts loaded yet."', () => {
    const s = state({ location: { label: 'X', lat: 1, lon: 1 } });
    const cards = document.createElement('ol');
    renderResortCards(cards, s, {});
    expect(cards.textContent).toBe('No resorts loaded yet.');
    const table = document.createElement('div');
    renderTable(table, s, {});
    expect(table.textContent).toBe('No resorts loaded yet.');
    const snowsure = document.createElement('section');
    renderSnowsureCard(snowsure, s);
    expect(snowsure.textContent).toContain('Select a resort to get an explanation');
  });
});
