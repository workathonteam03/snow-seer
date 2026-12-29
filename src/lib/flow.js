// Rules the app applies on every hash change of the three-step flow (Search, Resorts, Resort
// detail) and the pages (Legal notice, Privacy, What's new). Pure: no DOM, no time access, so `main.js` only wires them up.

import { formatRoute, PAGES, STEPS } from './route.js';
import { addDaysISO, todayISO } from './dates.js';
import { FORECAST_DAYS, FORECAST_MAX_AGE_MS } from '../config.js';
import { SKIER_LEVELS, SKIER_PROFILES, DEFAULT_LEVEL, STATUS } from './decision.js';
import { countLabel } from './resortFacts.js';

const APP_NAME = 'Snow Seer';

/** Heading id that takes focus when a step is shown. */
export const STEP_FOCUS = Object.freeze({
  search: 'hero-title',
  resorts: 'resorts-title',
  resort: 'decision-title',
  legal: 'legal-title',
  privacy: 'privacy-title',
  changelog: 'changelog-title',
});

const PAGE_TITLES = Object.freeze({ legal: 'Legal notice', privacy: 'Privacy', changelog: "What's new" });

const isPage = (step) => PAGES.includes(step);

/** Identity of a place: coordinates rounded to the precision the URL carries. */
export const coordKey = (loc) => `${loc.lat.toFixed(4)},${loc.lon.toFixed(4)}`;

/** Identity of a load: the place and the chosen radius in km, or `auto` without one. */
export const loadKey = (location, radius) => `${coordKey(location)}|${radius ?? 'auto'}`;

const DATE_RESET_NOTICE = Object.freeze({
  key: 'route-date-reset',
  kind: 'info',
  message: `That date is outside the ${FORECAST_DAYS}-day forecast – showing today instead.`,
  scope: 'app',
});

const isLoading = (state) => Boolean(state.loading?.resorts || state.loading?.weather);
const selectedRow = (state) => state.rows.find((row) => row.resort.id === state.selectedResortId) ?? null;

/**
 * Normalises a parsed route.
 * 1. Resorts/Resort without a location → Search, with a replace redirect and no notice.
 * 2. No date → today, silent redirect. 3. Date outside the forecast window → today, redirect, notice.
 * 4. Unknown level → DEFAULT_LEVEL, silent redirect. 5. `load` when the location and radius are not the
 * loaded ones. Every redirect keeps the radius.
 * The Search step gets normalised date and level too, but never a redirect or a notice: its URL is
 * only the form's starting point, so `#/` (and any rule-1 target) settles without a redirect loop.
 * A page (Legal notice, Privacy, What's new) is treated like Search, and it never loads: a deep link
 * to a page fetches nothing until Back returns to a flow step. `from` passes the page's origin on.
 */
export function resolveRoute(route, { today, loadedKey }) {
  const { location, radius = null } = route.search;
  let { step, resortId } = route;
  let { date, level } = route.search;
  let redirect = null;
  const notices = [];

  if (STEPS.includes(step) && step !== 'search' && location === null) {
    redirect = formatRoute({ step: 'search', resortId: null, search: { location: null, date, level, radius } });
    step = 'search';
    resortId = null;
  }
  const onSearch = step === 'search' || isPage(step);
  let changed = false;

  if (date == null) {
    date = today;
    changed = true;
  } else if (date < today || date > addDaysISO(today, FORECAST_DAYS - 1)) {
    date = today;
    changed = true;
    if (!onSearch) notices.push({ ...DATE_RESET_NOTICE });
  }
  if (!SKIER_LEVELS.includes(level)) {
    level = DEFAULT_LEVEL;
    changed = true;
  }
  if (changed && !onSearch) {
    redirect = formatRoute({ step, resortId, search: { location, date, level, radius } });
  }

  const load = !isPage(step) && location !== null && loadKey(location, radius) !== loadedKey;
  return { step, resortId, location, date, level, radius, load, redirect, notices, from: route.from ?? null };
}

/**
 * `selectedResortId` after a resolved route: the route's id on the Resort step, null everywhere else
 * (no row is marked and no third step tab shows once the user leaves the Resort step).
 */
export function routeSelection(res) {
  return res.step === 'resort' ? res.resortId : null;
}

/**
 * Whether showing `next` ({ step, resortId }) scrolls to the top and focuses the step's heading:
 * only on a step change or another resort. A same-step route change (a day in the 7-day outlook,
 * a date reset) leaves scroll and focus where the user is.
 */
export function movesFocus(previous, next) {
  return previous === null || previous.step !== next.step || previous.resortId !== next.resortId;
}

/**
 * A search commit for the location and radius whose last load failed retries the load: the route
 * alone does not, because that search still counts as loaded (`resolveRoute`'s rule 5).
 */
export function retryOnCommit(location, { loadedKey, lastLoadFailed, radius = null }) {
  return lastLoadFailed && loadedKey !== null && loadKey(location, radius) === loadedKey;
}

/**
 * Whether a forecast requested at `loadedAt` (epoch ms, null = never) is too old at `now`: by age,
 * or because the local calendar day changed.
 */
export function isForecastStale(loadedAt, now, maxAgeMs = FORECAST_MAX_AGE_MS) {
  if (loadedAt === null) return false;
  return now - loadedAt >= maxAgeMs || todayISO(new Date(now)) !== todayISO(new Date(loadedAt));
}

/**
 * Whether `location` with `radius` is the loaded search, no load is running and its forecast is
 * stale. A stale failed load is fetched again too.
 */
export function needsRefresh(location, { loadedKey, pendingKey, loadedAt, now, radius = null }) {
  if (location == null || loadKey(location, radius) !== loadedKey) return false;
  return pendingKey === null && isForecastStale(loadedAt, now);
}

/**
 * The search a page link (footer links, a page's Back) carries. Opened from Search, it carries the
 * location and radius only when they are the loaded (or loading) ones: a startup geolocation only
 * pre-fills the search, and a pre-fill in the URL would make Back to `#/?loc=…` load it (rule 5) with
 * no search committed. `pendingKey` counts because `selectLocation` renders before it sets `loadedKey`.
 */
export function pageLinkSearch(search, { originStep, loadedKey, pendingKey = null }) {
  const { location, radius } = search;
  const key = location === null ? null : loadKey(location, radius);
  const keep = originStep !== 'search' || (key !== null && (key === loadedKey || key === pendingKey));
  return keep ? { ...search } : { ...search, location: null, radius: null };
}

/**
 * On the Resort step, once a load has finished, a resort id that is not in the list sends the user
 * back to the Resorts step of the same search. Null while loading and after a failed load (the
 * failure notice and its Retry cover that case).
 */
export function missingResort(state) {
  if (state.step !== 'resort' || isLoading(state) || !state.location) return null;
  if (state.resortSource === null && state.rows.length === 0) return null;
  if (selectedRow(state)) return null;
  const search = { location: state.location, date: state.date, level: state.level, radius: state.radius ?? null };
  return {
    redirect: formatRoute({ step: 'resorts', resortId: null, search }),
    notice: {
      key: 'route-resort-missing',
      kind: 'warning',
      message: `That resort is not in the list near ${state.location.label}. Pick one below.`,
      scope: 'app',
    },
  };
}

export function documentTitle(state) {
  if (isPage(state.step)) return `${PAGE_TITLES[state.step]} – ${APP_NAME}`;
  if (state.step === 'resorts' && state.location) return `Resorts near ${state.location.label} – ${APP_NAME}`;
  if (state.step === 'resort') {
    const row = isLoading(state) ? null : selectedRow(state);
    return row ? `${row.resort.name} – ${APP_NAME}` : `Loading resort… – ${APP_NAME}`;
  }
  return `${APP_NAME} – Is it a ski day?`;
}

/**
 * The place name of a label: the text before the first comma that is not inside brackets, so
 * "Munich, Bavaria, Germany" gives "Munich" and "My location (47.1, 11.1)" stays whole.
 * The whole trimmed label when there is no such comma or the text before it is empty.
 */
export function shortPlaceLabel(label) {
  if (typeof label !== 'string') return '';
  const text = label.trim();
  let depth = 0;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === '(') depth += 1;
    else if (ch === ')') depth = Math.max(0, depth - 1);
    else if (ch === ',' && depth === 0) return text.slice(0, i).trim() || text;
  }
  return text;
}

/** Heading of the Resorts step: "5 resorts near Munich"; no count while loading or without rows. */
export function resortsHeading(state) {
  if (!state.location) return 'Resorts';
  const place = shortPlaceLabel(state.location.label);
  const n = state.rows.length;
  return n > 0 ? `${countLabel(n, 'resort', 'resorts')} near ${place}` : `Resorts near ${place}`;
}

const SORT_LABELS = Object.freeze({ distance: 'distance', snow: 'fresh snow', size: 'size' });

/** Lead line under the Resorts heading; names the chosen sort, and the skier level when it is known. */
export function resortsLead(state) {
  const level = SKIER_PROFILES[state.level]?.label;
  const sortLabel = SORT_LABELS[state.sort];
  if (sortLabel) {
    const rank = level ? ` # is the Match Score rank for ${level} skiers.` : '';
    return `Sorted by ${sortLabel}.${rank} Tick two to compare.`;
  }
  return level ? `Ranked by Match Score for ${level} skiers. Tick two to compare.` : 'Tick two to compare.';
}

const countStatus = (rows, status) => rows.filter((row) => row.decision?.status === status).length;

/** Text for the step's live region. */
export function stepStatusText(state) {
  if (isPage(state.step)) return '';
  if (state.step === 'search' || !state.location) return '';
  const { label } = state.location;
  if (isLoading(state)) return `Loading resorts near ${label}…`;

  if (state.step === 'resorts') {
    const { rows } = state;
    const unknown = countStatus(rows, STATUS.UNKNOWN);
    const counts = `${countStatus(rows, STATUS.GO)} GO, ${countStatus(rows, STATUS.CAUTION)} MAYBE, ${countStatus(rows, STATUS.NO_GO)} NO-GO`;
    const withoutData = unknown > 0 ? `, ${unknown} without data` : '';
    return `${countLabel(rows.length, 'resort', 'resorts')} near ${label}: ${counts}${withoutData}.`;
  }
  if (state.step === 'resort') {
    const row = selectedRow(state);
    return row ? `${row.resort.name}: ${row.decision.status}.` : '';
  }
  return '';
}
