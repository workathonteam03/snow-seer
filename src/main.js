import './style.css';
import { DEBOUNCE_MS, MIN_QUERY_LEN, COMPANY, ATTRIBUTION_URLS } from './config.js';
import { createStore } from './state.js';
import { todayISO } from './lib/dates.js';
import { DEFAULT_LEVEL, SKIER_LEVELS, collectAlerts } from './lib/decision.js';
import { debounce } from './lib/debounce.js';
import { createLatestGuard, createCommitTracker } from './lib/latest.js';
import { toggleCompareSelection, pruneSelection } from './lib/compare.js';
import { rankRows } from './lib/ranking.js';
import { createNoticeCenter } from './lib/noticeCenter.js';
import { parseRoute, formatRoute, withStep, toPage, backFrom, PAGES } from './lib/route.js';
import { BUILD_INFO, formatVersion } from './lib/buildInfo.js';
import {
  resolveRoute,
  coordKey,
  missingResort,
  routeSelection,
  movesFocus,
  retryOnCommit,
  pageLinkSearch,
  STEP_FOCUS,
  documentTitle,
  stepStatusText,
} from './lib/flow.js';
import { createHashNavigator } from './lib/hashNav.js';
import { createProfileLoader } from './services/profiles.js';
import { loadDashboard, buildRows } from './services/dashboard.js';
import { createLocationFlow } from './services/locationFlow.js';
import { geocodeCity } from './api/geocoding.js';
import { askSnowSure } from './api/snowsure.js';
import { describeError, isAborted } from './api/http.js';
import { initSidebar, renderSidebar } from './ui/sidebar.js';
import { renderTable } from './ui/table.js';
import { renderResortCards } from './ui/resortList.js';
import { renderSourcePill } from './ui/sourceLabel.js';
import { renderAlerts, renderRoadAlerts } from './ui/alerts.js';
import { renderDecisionCard } from './ui/decisionCard.js';
import { renderWeekTimeline } from './ui/weekTimeline.js';
import { renderSnowsureCard } from './ui/snowsureCard.js';
import { renderNotices, renderToasts } from './ui/notices.js';
import { openCompareModal, closeCompareModal } from './ui/compareModal.js';
import { renderStepNav } from './ui/stepNav.js';
import { renderSearchSummary } from './ui/searchSummary.js';
import { renderResortProfile } from './ui/resortProfileCard.js';
import { mountFooter, updateFooterLinks } from './ui/footer.js';
import { renderLegalNotice, renderPrivacy } from './ui/legalPages.js';
import { renderChangelogPage } from './ui/changelogPage.js';

// Optional demo key; every VITE_* value ends up in the public bundle (see README).
const SNOWSURE_API_KEY = import.meta.env.VITE_SNOWSURE_API_KEY || '';

const $ = (id) => document.getElementById(id);
const els = {
  roadAlerts: $('road-alerts'),
  alerts: $('alerts'),
  notices: $('notices'),
  toasts: $('toasts'),
  decision: $('decision-card'),
  timeline: $('week-timeline'),
  snowsure: $('snowsure-card'),
  table: $('table-container'),
  cards: $('resort-cards'),
  source: $('resort-source'),
  modalRoot: $('modal-root'),
  compareButton: $('compare-button'),
  locationInput: $('location-input'),
  stepBar: $('step-bar'),
  searchSummary: $('search-summary'),
  stepStatus: $('step-status'),
  profile: $('resort-profile'),
  backToResorts: $('back-to-resorts'),
  resortsTitle: $('resorts-title'),
  stepSections: [...document.querySelectorAll('#main > [data-step]')],
  footer: $('data-licence'),
  pageBack: { legal: $('legal-back'), privacy: $('privacy-back'), changelog: $('changelog-back') },
  pageContent: { legal: $('legal-content'), privacy: $('privacy-content'), changelog: $('changelog-content') },
};

const store = createStore({
  step: 'search',
  location: null,
  locationPreview: null,
  geocodeError: null,
  date: todayISO(),
  level: DEFAULT_LEVEL,
  resorts: [],
  resortSource: null,
  forecasts: null,
  roadForecasts: null,
  rows: [],
  loading: { location: false, resorts: false, weather: false, snowsure: false, geocode: false },
  notices: [],
  weatherError: null,
  geoHint: null,
  // Comes only from the route: the Resort step's id, kept on the Resorts step to mark the last resort.
  selectedResortId: null,
  compareIds: [],
  snowsure: null,
  profile: { resortId: null, status: 'loading', data: null },
});

const setLoading = (patch) => store.setState({ loading: { ...store.getState().loading, ...patch } });

const notices = createNoticeCenter({
  getNotices: () => store.getState().notices,
  setNotices: (list) => store.setState({ notices: list }),
});

// One guard per request family: a newer request aborts the older one and stale results are dropped.
const loadGuard = createLatestGuard();
const geocodeGuard = createLatestGuard();
const snowsureGuard = createLatestGuard();
const profileGuard = createLatestGuard();
// A location the user commits while a geolocation request is pending wins over its late result.
const userCommits = createCommitTracker();

const profiles = createProfileLoader();

let loadedKey = null;
let pendingKey = null;
let lastLoadFailed = false;

// ---------------------------------------------------------------------------
// Location loading
// ---------------------------------------------------------------------------

async function selectLocation(loc, { force = false } = {}) {
  // No default location: without one nothing is selected and nothing is requested.
  if (!loc) return;
  const key = coordKey(loc);
  if (!force && (key === pendingKey || (key === loadedKey && !lastLoadFailed && pendingKey === null))) return;

  console.log('[SnowSeer] Location selected:', loc.label, 'lat', loc.lat, 'lon', loc.lon);
  const ticket = loadGuard.next();
  pendingKey = key;
  snowsureGuard.next(); // drop any SnowSure answer for the previous list
  closeCompareModal();
  notices.clearScope('load');
  const s = store.getState();
  store.setState({
    location: loc,
    resorts: [],
    forecasts: null,
    roadForecasts: null,
    rows: [],
    weatherError: null,
    snowsure: null,
    loading: { ...s.loading, resorts: true, weather: true, snowsure: false },
  });

  try {
    const result = await loadDashboard(loc, { signal: ticket.signal });
    if (!ticket.isCurrent()) return;
    if (result.notice) notices.add({ ...result.notice, scope: 'load', origin: 'system', key: `load-${result.notice.kind}` });
    const state = store.getState();
    const rows = rankRows(buildRows(result.resorts, result.forecasts, state.date, state.level, result.roadForecasts));
    store.setState({
      resorts: result.resorts,
      resortSource: result.source,
      forecasts: result.forecasts,
      roadForecasts: result.roadForecasts,
      rows,
      weatherError: result.weatherError,
      compareIds: pruneSelection(state.compareIds, result.resorts),
      loading: { ...state.loading, resorts: false, weather: false },
    });
    loadedKey = key;
    lastLoadFailed = Boolean(result.weatherError) || result.source === null;
    if (checkMissingResort()) return;
    refreshSnowSure();
  } catch (err) {
    if (isAborted(err) || !ticket.isCurrent()) return;
    const state = store.getState();
    store.setState({
      weatherError: `Could not load resorts and weather (${describeError(err)}).`,
      loading: { ...state.loading, resorts: false, weather: false },
    });
    loadedKey = key;
    lastLoadFailed = true;
  } finally {
    if (ticket.isCurrent()) pendingKey = null;
  }
}

// ---------------------------------------------------------------------------
// Geolocation
// ---------------------------------------------------------------------------

// Startup locates only when permission is already granted; failures never select a location.
// A startup success only pre-fills the search (team decision); a click success opens the results.
const flow = createLocationFlow({
  store,
  nav: navigator,
  notices,
  selectLocation: (loc, { startup = false } = {}) => {
    if (startup) {
      // A late answer never replaces the search of a Resorts/Resort route reached meanwhile.
      if (store.getState().step !== 'search') return;
      store.setState({ location: loc });
      els.locationInput.value = loc.label;
    } else {
      goToResults(loc);
    }
  },
  userCommits,
  clearInput: () => {
    els.locationInput.value = '';
  },
  focusInput: () => els.locationInput.focus(),
  isFocusFree: () => document.activeElement === null || document.activeElement === document.body,
});

// ---------------------------------------------------------------------------
// Location input (D11): typing previews, committing loads.
// ---------------------------------------------------------------------------

async function geocode(query) {
  const ticket = geocodeGuard.next();
  setLoading({ geocode: true });
  store.setState({ geocodeError: null });
  try {
    const place = await geocodeCity(query, { signal: ticket.signal });
    if (!ticket.isCurrent()) return null;
    if (!place) store.setState({ locationPreview: null, geocodeError: `No place found for "${query}".` });
    else store.setState({ locationPreview: { label: place.label, lat: place.lat, lon: place.lon } });
    return place;
  } catch (err) {
    if (isAborted(err) || !ticket.isCurrent()) return null;
    store.setState({ locationPreview: null, geocodeError: `Could not reach the geocoding service (${describeError(err)}). Try again.` });
    return null;
  } finally {
    if (ticket.isCurrent()) setLoading({ geocode: false });
  }
}

const debouncedGeocode = debounce((query) => geocode(query), DEBOUNCE_MS);

function onLocationInput(text) {
  const query = text.trim();
  store.setState({ geocodeError: null, locationPreview: null });
  if (query.length < MIN_QUERY_LEN) {
    debouncedGeocode.cancel();
    geocodeGuard.next(); // abort an in-flight preview for older text
    setLoading({ geocode: false });
    return;
  }
  debouncedGeocode(query);
}

function commitPreview(preview) {
  userCommits.commit();
  debouncedGeocode.cancel();
  geocodeGuard.next();
  setLoading({ geocode: false });
  els.locationInput.value = preview.label;
  store.setState({ locationPreview: null, geocodeError: null });
  goToResults(preview);
}

async function onLocationCommit(text) {
  const query = text.trim();
  debouncedGeocode.cancel();
  const { location } = store.getState();
  // "Check conditions" with an empty field (or the current location's own label, e.g. a
  // pre-filled "My location (…)") opens the results for that location, or asks for one.
  if (!query || (location && query === location.label)) {
    if (location) {
      userCommits.commit();
      goToResults(location);
    } else els.locationInput.focus();
    return;
  }
  const place = await geocode(query);
  if (place) commitPreview({ label: place.label, lat: place.lat, lon: place.lon });
}

// ---------------------------------------------------------------------------
// Date, level, selection, compare
// ---------------------------------------------------------------------------

function rebuildRows(patch, { snowsure = true } = {}) {
  const next = { ...store.getState(), ...patch };
  store.setState({ ...patch, rows: rankRows(buildRows(next.resorts, next.forecasts, next.date, next.level, next.roadForecasts)) });
  if (snowsure) refreshSnowSure();
}

async function refreshSnowSure() {
  const state = store.getState();
  if (state.step !== 'resort') return;
  const row = state.rows.find((r) => r.resort.id === state.selectedResortId);
  if (!row) return;
  const ticket = snowsureGuard.next();
  setLoading({ snowsure: true });
  const answer = await askSnowSure(
    { resort: row.resort, date: state.date, conditions: row.conditions, decision: row.decision, powderAlarm: row.powderAlarm, road: row.road },
    { apiKey: SNOWSURE_API_KEY, signal: ticket.signal },
  );
  if (!ticket.isCurrent()) return;
  store.setState({ snowsure: answer });
  setLoading({ snowsure: false });
}

/** Loads the offline profile of the shown resort; a newer id wins over an older answer. */
async function loadProfile(id) {
  const { profile } = store.getState();
  if (profile.resortId === id && profile.status === 'ready') return;
  const ticket = profileGuard.next();
  store.setState({ profile: { resortId: id, status: 'loading', data: null } });
  try {
    const data = await profiles.get(id);
    if (!ticket.isCurrent()) return;
    store.setState({ profile: { resortId: id, status: 'ready', data } });
  } catch {
    if (!ticket.isCurrent()) return;
    store.setState({ profile: { resortId: id, status: 'error', data: null } });
  }
}

function openCompare() {
  const { compareIds, rows, date } = store.getState();
  if (compareIds.length !== 2) return;
  const selected = compareIds.map((id) => rows.find((r) => r.resort.id === id)).filter(Boolean);
  if (selected.length !== 2) return;
  openCompareModal(els.modalRoot, selected, { date, returnFocusTo: els.compareButton });
}

// ---------------------------------------------------------------------------
// Routing: the hash drives the step, the load and the selection.
// ---------------------------------------------------------------------------

const searchOf = (state) => ({ location: state.location, date: state.date, level: state.level });

/** Hash of a step for the store's current search. */
const routeHref = (state, step, resortId = null) => formatRoute({ step, resortId, search: searchOf(state) });

/**
 * Search commit: the results route for a location with the current date and level; onRoute loads
 * it. Committing the location whose last load failed retries that load.
 */
function goToResults(location) {
  const { date, level } = store.getState();
  if (retryOnCommit(location, { loadedKey, lastLoadFailed })) selectLocation(location);
  nav.go(formatRoute({ step: 'resorts', resortId: null, search: { location, date, level } }));
}

/** Resort id not in the loaded list: back to the Resorts step of the same search, with a notice. */
function checkMissingResort() {
  const missing = missingResort(store.getState());
  if (!missing) return false;
  notices.add({ ...missing.notice, origin: 'system' });
  nav.go(missing.redirect, { replace: true });
  return true;
}

// A replace redirect re-enters onRoute synchronously; it inherits "initial" so a normalised
// first load still leaves focus alone.
let redirectingInitial = false;
// Step and resort last shown: only a change of either moves scroll and focus.
let lastShown = null;
// On a page (Legal notice, Privacy, What's new): the flow step it was opened from, for Back and
// for the footer links (page to page keeps it). Null on the flow steps.
let pageFrom = null;

const PAGE_RENDERERS = {
  legal: (el) => renderLegalNotice(el, COMPANY),
  privacy: (el) => renderPrivacy(el, { company: COMPANY }),
  changelog: (el) => renderChangelogPage(el, { build: BUILD_INFO }),
};

function onRoute(route, options) {
  const initial = options.initial || redirectingInitial;
  redirectingInitial = false;
  const res = resolveRoute(route, { today: todayISO(), loadedKey });
  for (const notice of res.notices) notices.add({ ...notice, origin: 'system' });
  if (res.redirect) {
    redirectingInitial = initial;
    nav.go(res.redirect, { replace: true });
    redirectingInitial = false;
    return;
  }

  closeCompareModal();
  // Never overwrite a draft the user is typing.
  if (res.location && res.step === 'search' && els.locationInput.value === '') els.locationInput.value = res.location.label;

  const isPage = PAGES.includes(res.step);
  pageFrom = isPage ? res.from : null;
  if (isPage) PAGE_RENDERERS[res.step](els.pageContent[res.step]);

  const state = store.getState();
  store.setState({
    step: res.step,
    ...(res.location ? { location: res.location } : {}),
    selectedResortId: routeSelection(res, state.selectedResortId),
  });
  // The Resort step asks SnowSure once below; the rebuild must not ask it a second time.
  if (res.date !== state.date || res.level !== state.level) rebuildRows({ date: res.date, level: res.level }, { snowsure: false });
  if (res.load) selectLocation(res.location);

  for (const section of els.stepSections) section.hidden = section.dataset.step !== res.step;
  document.title = documentTitle(store.getState());

  const shown = { step: res.step, resortId: res.resortId };
  if (!initial && movesFocus(lastShown, shown)) {
    window.scrollTo(0, 0);
    document.getElementById(STEP_FOCUS[res.step])?.focus({ preventScroll: true });
  }
  lastShown = shown;

  if (res.step === 'resort') {
    // Same location already loaded but an unknown id (e.g. edited URL): leave for the list.
    if (checkMissingResort()) return;
    loadProfile(res.resortId);
    refreshSnowSure();
  }
}

const nav = createHashNavigator({ win: window, onRoute });

// ---------------------------------------------------------------------------
// Rendering
// ---------------------------------------------------------------------------

const handlers = {
  onPreviewCommit: commitPreview,
  resortHref: (id) => routeHref(store.getState(), 'resort', id),
  onToggleCompare: (id) => store.setState({ compareIds: toggleCompareSelection(store.getState().compareIds, id) }),
  onDismiss: (id) => notices.dismiss(id),
  onPause: (id, reason) => notices.pause(id, reason),
  onResume: (id, reason) => notices.resume(id, reason),
  onFocusLocation: () => els.locationInput.focus(),
  onRetry: () => {
    const { location } = store.getState();
    if (location) selectLocation(location, { force: true });
  },
  // 7-day outlook: on the detail a day button replaces the route (Back does not walk every day).
  onDate: (date) => {
    const state = store.getState();
    if (state.step !== 'resort') {
      rebuildRows({ date });
      return;
    }
    const current = { step: state.step, resortId: state.selectedResortId, search: { ...searchOf(state), date } };
    nav.go(formatRoute(withStep(current, 'resort', state.selectedResortId)), { replace: true });
  },
};

function render(state) {
  const selectedRow = state.rows.find((r) => r.resort.id === state.selectedResortId);
  renderRoadAlerts(els.roadAlerts, state.loading.weather ? null : (selectedRow?.road ?? null));
  renderSidebar(null, state, handlers);
  renderAlerts(els.alerts, state.loading.weather ? [] : collectAlerts(state.rows));
  renderNotices(els.notices, state, handlers);
  renderToasts(els.toasts, state.notices, handlers);
  renderDecisionCard(els.decision, state, { ...handlers, resortsHref: routeHref(state, 'resorts') });
  renderWeekTimeline(els.timeline, state, handlers);
  renderSnowsureCard(els.snowsure, state);
  renderResortCards(els.cards, state, handlers);
  renderTable(els.table, state, handlers);
  renderSourcePill(els.source, state.resortSource, state.rows.length);

  const hasSearch = Boolean(state.location);
  renderStepNav(els.stepBar, state, {
    search: routeHref(state, 'search'),
    resorts: hasSearch ? routeHref(state, 'resorts') : null,
    resort: hasSearch && state.selectedResortId ? routeHref(state, 'resort', state.selectedResortId) : null,
  });
  renderSearchSummary(els.searchSummary, state, { changeHref: routeHref(state, 'search') });
  renderResortProfile(els.profile, state);
  els.backToResorts.href = hasSearch ? routeHref(state, 'resorts') : '#/';

  // A Search origin (the Search step, or a page opened from it) links only a loaded location.
  const originStep = pageFrom ? pageFrom.step : state.step;
  const current = {
    step: state.step,
    resortId: state.step === 'resort' ? state.selectedResortId : null,
    search: pageLinkSearch(searchOf(state), { originStep, loadedKey, pendingKey }),
    ...(pageFrom ? { from: pageFrom } : {}),
  };
  updateFooterLinks(els.footer, {
    legal: formatRoute(toPage(current, 'legal')),
    privacy: formatRoute(toPage(current, 'privacy')),
    changelog: formatRoute(toPage(current, 'changelog')),
  });
  const backHref = formatRoute(backFrom(current));
  for (const back of Object.values(els.pageBack)) if (back.getAttribute('href') !== backHref) back.setAttribute('href', backHref);
  const resortsTitle = hasSearch ? `Resorts near ${state.location.label}` : 'Resorts';
  if (els.resortsTitle.textContent !== resortsTitle) els.resortsTitle.textContent = resortsTitle;
  const status = stepStatusText(state);
  if (els.stepStatus.textContent !== status) els.stepStatus.textContent = status;
  document.title = documentTitle(state);
}

store.subscribe(render);

initSidebar({
  onInput: onLocationInput,
  onCommit: onLocationCommit,
  onGeolocate: () => flow.useMyLocation(),
  onDate: (date) => rebuildRows({ date }),
  onLevel: (level) => {
    if (SKIER_LEVELS.includes(level)) rebuildRows({ level });
  },
  onCompare: openCompare,
});

mountFooter(els.footer, { company: COMPANY, build: BUILD_INFO, year: new Date().getFullYear(), urls: ATTRIBUTION_URLS });
console.info(`Snow Seer ${formatVersion(BUILD_INFO)}`);

render(store.getState());
nav.start();
// Startup geolocation only pre-fills, and only when the link carries no location.
if (parseRoute(window.location.hash).search.location === null) flow.start();
