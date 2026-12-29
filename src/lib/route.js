// Hash routes for the three-step flow: Search (#/), Resorts overview (#/resorts?…) and
// Resort detail (#/resort/<id>?…), plus the pages Legal notice (#/legal), Privacy (#/privacy)
// and What's new (#/changelog). A page route carries the search and the flow step it was opened
// from (`from`, `rid`), so its Back link returns there. The query carries the search: the place
// (`loc`, `lat`, `lon`), `date`, `level` and, only when the user chose one, `radius` in km.
// Pure: no DOM, no time access.

import { readRadius } from './radius.js';

export const STEPS = Object.freeze(['search', 'resorts', 'resort']);

export const PAGES = Object.freeze(['legal', 'privacy', 'changelog']);

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const emptySearch = () => ({ location: null, date: null, level: null, radius: null });

const searchRoute = () => ({ step: 'search', resortId: null, search: emptySearch() });

const searchOrigin = () => ({ step: 'search', resortId: null });

const copySearch = ({ location, date, level, radius }) => ({
  location: location ? { ...location } : null,
  date,
  level,
  radius,
});

// A coordinate param is valid only when present, non-blank, finite and within its range.
function readCoord(params, key, limit) {
  const raw = params.get(key);
  if (raw === null || raw.trim() === '') return null;
  const value = Number(raw);
  return Number.isFinite(value) && Math.abs(value) <= limit ? value : null;
}

function readSearch(params) {
  const lat = readCoord(params, 'lat', 90);
  const lon = readCoord(params, 'lon', 180);
  let location = null;
  if (lat !== null && lon !== null) {
    const label = params.get('loc') || `${lat.toFixed(4)}, ${lon.toFixed(4)}`;
    location = { label, lat, lon };
  }
  const date = params.get('date');
  return {
    location,
    date: date !== null && DATE_RE.test(date) ? date : null,
    level: params.get('level'),
    radius: readRadius(params.get('radius')),
  };
}

// The flow step a page was opened from. Missing, unknown or page origins and a Resort origin
// without an id fall back to Search.
function readOrigin(params) {
  const step = params.get('from');
  if (step === 'resorts') return { step, resortId: null };
  if (step === 'resort') {
    const rid = params.get('rid');
    return rid ? { step, resortId: rid } : searchOrigin();
  }
  return searchOrigin();
}

// Returns the step and resort id for a hash path, or null when the path is not a known route.
function readPath(path) {
  if (path === '' || path === '/') return { step: 'search', resortId: null };
  if (path === '/resorts') return { step: 'resorts', resortId: null };
  const page = PAGES.find((name) => path === `/${name}`);
  if (page) return { step: page, resortId: null };
  const match = /^\/resort\/([^/]+)$/.exec(path);
  if (!match) return null;
  try {
    return { step: 'resort', resortId: decodeURIComponent(match[1]) };
  } catch {
    return null;
  }
}

export function parseRoute(hash) {
  const text = String(hash ?? '').replace(/^#/, '');
  const queryAt = text.indexOf('?');
  const path = queryAt === -1 ? text : text.slice(0, queryAt);
  const query = queryAt === -1 ? '' : text.slice(queryAt + 1);
  const target = readPath(path);
  if (!target) return searchRoute();
  const params = new URLSearchParams(query);
  const route = { ...target, search: readSearch(params) };
  if (PAGES.includes(target.step)) route.from = readOrigin(params);
  return route;
}

export function formatRoute(route) {
  let path = '#/';
  const isPage = PAGES.includes(route.step);
  if (isPage) path = `#/${route.step}`;
  else if (route.step === 'resorts') path = '#/resorts';
  else if (route.step === 'resort') path = `#/resort/${encodeURIComponent(route.resortId)}`;

  const { location, date, level, radius } = route.search ?? emptySearch();
  const params = new URLSearchParams();
  if (location) {
    params.set('loc', location.label);
    params.set('lat', location.lat.toFixed(4));
    params.set('lon', location.lon.toFixed(4));
  }
  if (date != null) params.set('date', date);
  if (level != null) params.set('level', level);
  if (radius != null) params.set('radius', radius);
  const from = route.from;
  if (isPage && from && from.step !== 'search') {
    params.set('from', from.step);
    if (from.step === 'resort') params.set('rid', from.resortId);
  }
  const query = params.toString();
  return query ? `${path}?${query}` : path;
}

export function withStep(route, step, resortId = null) {
  return { step, resortId, search: copySearch(route.search) };
}

/** The page route for `page`, opened from `route`. From a page it keeps that page's origin. */
export function toPage(route, page) {
  if (!PAGES.includes(page)) throw new TypeError(`unknown page: ${page}`);
  const from = PAGES.includes(route.step)
    ? { ...(route.from ?? searchOrigin()) }
    : { step: route.step, resortId: route.step === 'resort' ? route.resortId : null };
  return { step: page, resortId: null, search: copySearch(route.search), from };
}

/** The flow route a page's Back link returns to; a flow route gives a copy of itself. */
export function backFrom(route) {
  if (!PAGES.includes(route.step)) return withStep(route, route.step, route.resortId);
  const from = route.from ?? searchOrigin();
  return withStep(route, from.step, from.resortId);
}
