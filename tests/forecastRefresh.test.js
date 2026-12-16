// @vitest-environment jsdom
// The refresh wiring of main.js (#43). main.js adds window/document listeners at import and has no
// teardown, so every `it` here shares ONE app instance and they run IN ORDER, each moving the fake
// clock (only `Date` is faked) further on.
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
const MINUTE = 60_000;

let meteoDown = false;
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

const fetchImpl = routedFetch({
  meteo: (url) => (meteoDown ? jsonResponse('boom', 500) : datedForecast(url)),
});
const meteo = () => fetchImpl.count('meteo');

const $ = (selector) => document.querySelector(selector);
const status = () => $('#step-status').textContent;
const loading = () => $('#current-location').textContent.startsWith('Loading');

const advance = (minutes) => vi.setSystemTime(Date.now() + minutes * MINUTE);

function returnToTab() {
  Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
  document.dispatchEvent(new Event('visibilitychange'));
}

/** Lets queued hashchange events and pending loads finish. */
async function settle() {
  await new Promise((resolve) => setTimeout(resolve, 20));
  await vi.waitFor(() => expect(loading()).toBe(false), { timeout: 5000 });
}

async function goTo(hash) {
  window.location.hash = hash;
  await settle();
}

/** The number of meteo requests `action` causes. */
async function requestsFor(action) {
  const before = meteo();
  await action();
  await settle();
  return meteo() - before;
}

/** Meteo requests of one load. */
let perLoad = 0;

beforeAll(async () => {
  document.documentElement.innerHTML = html.replace(/<!doctype html>/i, '').replace(/<\/?html[^>]*>/gi, '');
  window.scrollTo = () => {};
  globalThis.fetch = fetchImpl;
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 11, 16, 10, 0));
  window.location.hash = `#/resorts?${SEARCH}&date=2026-12-16&level=intermediate`;
  await import('../src/main.js');
  await vi.waitFor(() => expect(meteo()).toBeGreaterThan(0), { timeout: 10_000 });
  await settle();
  expect($('[data-weather-error]')).toBeNull();
  perLoad = meteo();
}, 20_000);

afterAll(() => {
  vi.useRealTimers();
});

describe('forecast refresh in the app', () => {
  it('a tab return within the hour makes no request', async () => {
    advance(30);
    expect(await requestsFor(returnToTab)).toBe(0);
  });

  it('a tab return after an hour refetches and shows the loading state', async () => {
    advance(31);
    const before = meteo();
    returnToTab();
    expect(status()).toContain('Loading resorts near');
    await settle();
    expect(meteo() - before).toBe(perLoad);
  });

  it('visibilitychange and focus together start one load', async () => {
    advance(61);
    const requests = await requestsFor(() => {
      returnToTab();
      window.dispatchEvent(new Event('focus'));
    });
    expect(requests).toBe(perLoad);
  });

  it('search again for the same place after an hour refetches', async () => {
    advance(61);
    const requests = await requestsFor(() =>
      $('#location-form').dispatchEvent(new Event('submit', { cancelable: true })),
    );
    expect(requests).toBe(perLoad);
  });

  it('Today after an hour refetches', async () => {
    await goTo(`#/?${SEARCH}&date=2026-12-16&level=intermediate`);
    advance(61);
    expect(await requestsFor(() => $('#day-today').click())).toBe(perLoad);
  });

  it('Today within the hour makes no request', async () => {
    advance(5);
    expect(await requestsFor(() => $('#day-today').click())).toBe(0);
  });

  it('step navigation after an hour refetches', async () => {
    await goTo(`#/resorts?${SEARCH}&date=2026-12-16&level=intermediate`);
    const link = $('#resort-cards a[href^="#/resort/"]');
    advance(61);
    expect(await requestsFor(() => goTo(link.getAttribute('href')))).toBe(perLoad);
  });

  it('an outlook day that is already selected still refreshes', async () => {
    advance(61);
    const day = $('#week-timeline button[aria-pressed="true"]');
    expect(await requestsFor(() => day.click())).toBe(perLoad);
  });

  it('the next day a tab return rolls the date to today without a notice and refetches', async () => {
    await goTo(`#/resorts?${SEARCH}&date=2026-12-16&level=intermediate`);
    vi.setSystemTime(new Date(2026, 11, 17, 8, 0));
    expect(await requestsFor(returnToTab)).toBe(perLoad);
    expect(window.location.hash).toContain('date=2026-12-17');
    expect($('#day-today').getAttribute('aria-pressed')).toBe('true');
    expect(document.body.textContent).not.toContain('showing today instead');
  });

  it('the next day a search again goes to today without a notice', async () => {
    vi.setSystemTime(new Date(2026, 11, 18, 8, 0));
    const requests = await requestsFor(() =>
      $('#location-form').dispatchEvent(new Event('submit', { cancelable: true })),
    );
    expect(requests).toBe(perLoad);
    expect(window.location.hash).toContain('date=2026-12-18');
    expect(document.body.textContent).not.toContain('showing today instead');
  });

  it('the next day a tab return on the Search step selects today and keeps the typed draft', async () => {
    await goTo(`#/?${SEARCH}&date=2026-12-18&level=intermediate`);
    const hash = window.location.hash;
    $('#location-input').value = 'Kitz';
    vi.setSystemTime(new Date(2026, 11, 19, 8, 0));
    expect(await requestsFor(returnToTab)).toBe(perLoad);
    expect($('#day-today').getAttribute('aria-pressed')).toBe('true');
    expect($('#location-input').value).toBe('Kitz');
    expect(window.location.hash).toBe(hash);
    $('#location-input').value = '';
  });

  it('a failed refresh shows the weather error with Retry', async () => {
    await goTo(`#/resorts?${SEARCH}&date=2026-12-19&level=intermediate`);
    meteoDown = true;
    advance(61);
    await requestsFor(returnToTab);
    expect($('[data-weather-error] [data-retry]').textContent).toBe('Retry');
  });

  it('Retry after midnight selects today', async () => {
    meteoDown = false;
    vi.setSystemTime(new Date(2026, 11, 20, 8, 0));
    expect(await requestsFor(() => $('[data-weather-error] [data-retry]').click())).toBe(perLoad);
    expect(window.location.hash).toContain('date=2026-12-20');
    expect($('#day-today').getAttribute('aria-pressed')).toBe('true');
    expect($('[data-weather-error]')).toBeNull();
    expect(document.body.textContent).not.toContain('showing today instead');
  });

  it('a tab return on a page makes no request', async () => {
    await goTo('#/legal');
    advance(61);
    expect(await requestsFor(returnToTab)).toBe(0);
  });
});
