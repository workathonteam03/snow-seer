// Hash routes for the three-step flow: Search (#/), Resorts overview (#/resorts?…) and
// Resort detail (#/resort/<id>?…). Pure: no DOM, no time access.

export const STEPS = Object.freeze(['search', 'resorts', 'resort']);

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const emptySearch = () => ({ location: null, date: null, level: null });

const searchRoute = () => ({ step: 'search', resortId: null, search: emptySearch() });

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
  };
}

// Returns the step and resort id for a hash path, or null when the path is not a known route.
function readPath(path) {
  if (path === '' || path === '/') return { step: 'search', resortId: null };
  if (path === '/resorts') return { step: 'resorts', resortId: null };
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
  return { ...target, search: readSearch(new URLSearchParams(query)) };
}

export function formatRoute(route) {
  let path = '#/';
  if (route.step === 'resorts') path = '#/resorts';
  else if (route.step === 'resort') path = `#/resort/${encodeURIComponent(route.resortId)}`;

  const { location, date, level } = route.search ?? emptySearch();
  const params = new URLSearchParams();
  if (location) {
    params.set('loc', location.label);
    params.set('lat', location.lat.toFixed(4));
    params.set('lon', location.lon.toFixed(4));
  }
  if (date != null) params.set('date', date);
  if (level != null) params.set('level', level);
  const query = params.toString();
  return query ? `${path}?${query}` : path;
}

export function withStep(route, step, resortId = null) {
  const { location, date, level } = route.search;
  return {
    step,
    resortId,
    search: { location: location ? { ...location } : null, date, level },
  };
}
