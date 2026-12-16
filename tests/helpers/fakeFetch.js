import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// Path-based (not `new URL`): under jsdom the global URL is jsdom's, which fs rejects.
const fixturesDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'fixtures');
const readFixture = (name) => JSON.parse(readFileSync(join(fixturesDir, name), 'utf8'));

export const forecastFixture = readFixture('forecast-2days.json');
export const overpassFixture = readFixture('overpass-sample.json');

export const jsonResponse = (body, status = 200) =>
  new Response(typeof body === 'string' ? body : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

/** Never settles until its signal aborts. */
export const hang = (init) =>
  new Promise((_resolve, reject) => {
    init.signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
  });

/** A forecast response with one location per requested latitude. */
export function forecastResponseFor(url) {
  const count = new URL(url).searchParams.get('latitude').split(',').length;
  return count === 1 ? forecastFixture : Array.from({ length: count }, () => forecastFixture);
}

/**
 * Fake fetch routing by host (every Overpass mirror → 'overpass'). `routes` maps 'overpass' | 'meteo' | 'geocoding' | 'snowsure'
 * to `(url, init) => Response | Promise<Response>`. Records every call.
 */
export function routedFetch(routes) {
  const calls = [];
  const fetchImpl = async (url, init = {}) => {
    const key = url.includes('overpass')
      ? 'overpass'
      : url.includes('geocoding-api')
        ? 'geocoding'
        : url.includes('api.open-meteo.com')
          ? 'meteo'
          : url.includes('snowsure')
            ? 'snowsure'
            : 'other';
    calls.push({ key, url, init });
    const route = routes[key];
    if (!route) throw new Error(`Unexpected fetch to ${url}`);
    return route(url, init);
  };
  fetchImpl.calls = calls;
  fetchImpl.count = (key) => calls.filter((c) => c.key === key).length;
  return fetchImpl;
}
