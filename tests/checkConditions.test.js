// @vitest-environment jsdom
// "Check conditions" for a place that is already loaded (#44). main.js adds window/document listeners at
// import and has no teardown, so every `it` here shares ONE app instance and they run IN ORDER.
import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { routedFetch, jsonResponse, forecastResponseFor } from './helpers/fakeFetch.js';
import { addDaysISO, todayISO } from '../src/lib/dates.js';
import { PAST_DAYS } from '../src/config.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const html = readFileSync(join(root, 'index.html'), 'utf8');

const SEARCH = 'loc=Innsbruck&lat=47.2692&lon=11.4041';

/** The fixture forecast re-dated so that its window starts PAST_DAYS before the fake today. */
function datedForecast(url) {
  const first = addDaysISO(todayISO(), -PAST_DAYS);
  const redate = (forecast) => {
    const days = [...new Set(forecast.hourly.time.map((t) => t.slice(0, 10)))];
    const time = forecast.hourly.time.map((t) => `${addDaysISO(first, days.indexOf(t.slice(0, 10)))}${t.slice(10)}`);
    return { ...forecast, hourly: { ...forecast.hourly, time } };
  };
  const body = forecastResponseFor(url);
  return jsonResponse(Array.isArray(body) ? body.map(redate) : redate(body));
}

// The one match has the loaded place's coordinates, under a longer label.
const fetchImpl = routedFetch({
  meteo: datedForecast,
  geocoding: () =>
    jsonResponse({
      results: [
        { id: 2775220, name: 'Innsbruck', admin1: 'Tyrol', country: 'Austria', latitude: 47.2692, longitude: 11.4041 },
      ],
    }),
});

const $ = (selector) => document.querySelector(selector);
const loading = () => $('#current-location').textContent.startsWith('Loading');

/** Lets queued hashchange events, searches and pending loads finish. */
async function settle() {
  await new Promise((resolve) => setTimeout(resolve, 20));
  await vi.waitFor(() => expect(loading()).toBe(false), { timeout: 5000 });
}

/**
 * The Search step with an empty field, so that the route fills it with the loaded place's label. A submit on
 * the initial route or on a Resorts hash would move nothing and prove nothing.
 */
async function openSearchStep() {
  $('#location-input').value = '';
  window.location.hash = `#/?${SEARCH}&date=2026-12-16&level=intermediate`;
  await settle();
  expect($('#step-search').hidden).toBe(false);
}

/** Submits the form ("Check conditions" or Enter) and returns the requests it caused. */
async function checkConditions() {
  window.scrollTo.mockClear();
  const meteo = fetchImpl.count('meteo');
  const geocoding = fetchImpl.count('geocoding');
  $('#location-form').dispatchEvent(new Event('submit', { cancelable: true }));
  // A search that geocodes first waits for the bundled ski areas before it can navigate.
  await vi.waitFor(() => expect($('#step-resorts').hidden).toBe(false), { timeout: 5000 });
  await settle();
  return { meteo: fetchImpl.count('meteo') - meteo, geocoding: fetchImpl.count('geocoding') - geocoding };
}

function expectOnResults(date) {
  expect(window.location.hash).toMatch(/^#\/resorts\?/);
  expect(window.location.hash).toContain(`date=${date}`);
  expect($('#step-resorts').hidden).toBe(false);
  expect($('#step-search').hidden).toBe(true);
  expect(window.scrollTo).toHaveBeenCalledWith(0, 0);
  expect(document.activeElement.id).toBe('resorts-title');
}

beforeAll(async () => {
  document.documentElement.innerHTML = html.replace(/<!doctype html>/i, '').replace(/<\/?html[^>]*>/gi, '');
  window.scrollTo = vi.fn();
  globalThis.fetch = fetchImpl;
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 11, 16, 10, 0));
  window.location.hash = `#/resorts?${SEARCH}&date=2026-12-16&level=intermediate`;
  await import('../src/main.js');
  await vi.waitFor(() => expect(fetchImpl.count('meteo')).toBeGreaterThan(0), { timeout: 10_000 });
  await settle();
  expect($('[data-weather-error]')).toBeNull();
}, 20_000);

afterAll(() => {
  vi.useRealTimers();
});

describe('Check conditions for the loaded place', { timeout: 15_000 }, () => {
  it('Tomorrow then Check conditions for the loaded place opens Resorts, scrolls to the top and focuses its heading', async () => {
    await openSearchStep();
    expect($('#location-input').value).toBe('Innsbruck');
    $('#day-tomorrow').click();
    const requests = await checkConditions();
    expectOnResults('2026-12-17');
    expect(requests).toEqual({ meteo: 0, geocoding: 0 });
  });

  it('Check conditions with nothing changed opens Resorts for the loaded place', async () => {
    await openSearchStep();
    expect($('#location-input').value).toBe('Innsbruck');
    const requests = await checkConditions();
    expectOnResults('2026-12-16');
    expect(requests).toEqual({ meteo: 0, geocoding: 0 });
  });

  it('Check conditions with edited text that geocodes to the loaded place still opens Resorts', async () => {
    await openSearchStep();
    $('#location-input').value = 'Innsbruck, Tyrol';
    $('#day-tomorrow').click();
    const requests = await checkConditions();
    expectOnResults('2026-12-17');
    expect(requests.geocoding).toBeGreaterThanOrEqual(1);
    expect(requests.meteo).toBe(0);
    expect($('#location-input').value).toBe('Innsbruck, Tyrol, Austria');
  });
});
