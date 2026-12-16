import { GEO_TIMEOUT_MS } from '../config.js';

/** User-facing texts per failure class. */
export const GEO_MESSAGES = Object.freeze({
  denied: "Location is blocked. Enable it in your browser's site settings, or type a city.",
  unavailable: "Couldn't get a position, try again or type a city",
  timeout: 'Took too long, try again',
  unsupported: "This browser can't share your location. Type a city instead.",
});

/** A geolocation failure raised by the app itself. `code`: 1 | 2 | 3 | 'unsupported'. */
export class GeoError extends Error {
  constructor(code, message = `Geolocation failed (${code})`) {
    super(message);
    this.name = 'GeoError';
    this.code = code;
  }
}

/**
 * One position request with the app's own timer (the API timeout does not cover the time a
 * permission prompt stays open). Settles once; a late browser callback is ignored.
 */
export function requestPosition({ geolocation, timeoutMs = GEO_TIMEOUT_MS, timers = {} } = {}) {
  const setT = timers.setTimeout ?? globalThis.setTimeout;
  const clearT = timers.clearTimeout ?? globalThis.clearTimeout;
  return new Promise((resolve, reject) => {
    if (!geolocation || typeof geolocation.getCurrentPosition !== 'function') {
      reject(new GeoError('unsupported', 'Geolocation is not supported'));
      return;
    }
    let settled = false;
    const timer = setT(() => {
      if (settled) return;
      settled = true;
      reject(new GeoError(3, 'Geolocation timed out'));
    }, timeoutMs);
    const settle = (fn, value) => {
      if (settled) return;
      settled = true;
      clearT(timer);
      fn(value);
    };
    geolocation.getCurrentPosition(
      (pos) => settle(resolve, pos),
      (err) => settle(reject, err),
      { timeout: timeoutMs, maximumAge: 10 * 60 * 1000, enableHighAccuracy: false },
    );
  });
}

/** Reads `err.code` only: a real GeolocationPositionError is not constructible in tests. */
export function classifyGeoError(err) {
  const code = err !== null && typeof err === 'object' ? err.code : undefined;
  if (code === 1) return 'denied';
  if (code === 3) return 'timeout';
  if (code === 'unsupported') return 'unsupported';
  return 'unavailable';
}

const PERMISSION_STATES = new Set(['granted', 'denied', 'prompt']);

/** The geolocation permission state, or 'unknown' when it cannot be read. Never throws. */
export async function queryGeoPermission(nav, { onChange } = {}) {
  try {
    if (typeof nav?.permissions?.query !== 'function') return 'unknown';
    const status = await nav.permissions.query({ name: 'geolocation' });
    const state = status?.state;
    if (!PERMISSION_STATES.has(state)) return 'unknown';
    if (onChange) {
      const notify = () => {
        if (PERMISSION_STATES.has(status.state)) onChange(status.state);
      };
      if (typeof status.addEventListener === 'function') status.addEventListener('change', notify);
      else if ('onchange' in status) status.onchange = notify;
    }
    return state;
  } catch {
    return 'unknown';
  }
}
