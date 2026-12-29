import './style.css';
import { COMPANY, ATTRIBUTION_URLS } from './config.js';
import { createStore } from './state.js';
import { todayISO, rollToToday } from './lib/dates.js';
import { DEFAULT_LEVEL, SKIER_LEVELS, collectAlerts } from './lib/decision.js';
import { createLatestGuard, createCommitTracker } from './lib/latest.js';
import { toggleCompareSelection, pruneSelection } from './lib/compare.js';
import { rankRows, DEFAULT_SORT, SORT_KEYS } from './lib/ranking.js';
import { readRadius } from './lib/radius.js';
import { createNoticeCenter } from './lib/noticeCenter.js';
import { parseRoute, formatRoute, withStep, toPage, backFrom, PAGES } from './lib/route.js';
import { BUILD_INFO, formatVersion } from './lib/buildInfo.js';
import {
  resolveRoute,
  coordKey,
  loadKey,
  missingResort,
  routeSelection,
  movesFocus,
  retryOnCommit,
  isForecastStale,
  needsRefresh,
  pageLinkSearch,
  STEP_FOCUS,
  documentTitle,
  stepStatusText,
  resortsHeading,
  resortsLead,
} from './lib/flow.js';
import { createHashNavigator } from './lib/hashNav.js';
import { watchTabReturn } from './lib/tabReturn.js';
import { createProfileLoader } from './services/profiles.js';
import { loadDashboard, buildRows } from './services/dashboard.js';
import { failedCoverage } from './services/resorts.js';
import { createLocationFlow } from './services/locationFlow.js';
import { createPlaceSearch } from './services/placeSearch.js';
import { describeError, isAborted } from './api/http.js';
import { reverseGeocode } from './api/reverseGeocode.js';
import { initSidebar, renderSidebar, readSearchRadius, showSearchRadius } from './ui/sidebar.js';
import { renderResortCards } from './ui/resortList.js';
import { initResortToolbar, renderResortToolbar } from './ui/resortToolbar.js';
import { bestWeekView } from './lib/bestWeek.js';
import { renderBestWeek } from './ui/bestWeek.js';
import { renderAlerts, renderRoadAlerts } from './ui/alerts.js';
import { renderDecisionCard } from './ui/decisionCard.js';
import { renderWeekTimeline } from './ui/weekTimeline.js';
import { renderScoreHint } from './ui/scoreHintCard.js';
import { renderNotices, renderToasts } from './ui/notices.js';
import { openCompareModal, closeCompareModal } from './ui/compareModal.js';
import { renderStepNav } from './ui/stepNav.js';
import { renderSearchSummary } from './ui/searchSummary.js';
import { renderResortProfile } from './ui/resortProfileCard.js';
import { mountFooter, updateFooterLinks } from './ui/footer.js';
import { renderLegalNotice, renderPrivacy } from './ui/legalPages.js';
import { renderChangelogPage } from './ui/changelogPage.js';

const $ = (id) => document.getElementById(id);
const els = {
  roadAlerts: $('road-alerts'),
  alerts: $('alerts'),
  notices: $('notices'),
  toasts: $('toasts'),
  decision: $('decision-card'),
  timeline: $('week-timeline'),
  scoreHint: $('score-hint'),
  cards: $('resort-cards'),
  modalRoot: $('modal-root'),
  compareButton: $('compare-button'),
  locationInput: $('location-input'),
  stepBar: $('step-bar'),
  searchSummary: $('search-summary'),
  stepStatus: $('step-status'),
  profile: $('resort-profile'),
  backToResorts: $('back-to-resorts'),
  resortsTitle: $('resorts-title'),
  resortsLead: $('resorts-lead'),
  stepSections: [...document.querySelectorAll('#main > [data-step]')],
  footer: $('data-licence'),
  pageBack: { legal: $('legal-back'), privacy: $('privacy-back'), changelog: $('changelog-back') },
  pageContent: { legal: $('legal-content'), privacy: $('privacy-content'), changelog: $('changelog-content') },
};

const store = createStore({
  step: 'search',
  location: null,
  radius: null,
  coverage: null,
  sort: DEFAULT_SORT,
  locationMatches: null,
  geocodeError: null,
  date: todayISO(),
  level: DEFAULT_LEVEL,
  resorts: [],
  resortSource: null,
  forecasts: null,
  roadForecasts: null,
  rows: [],
  loading: { location: false, resorts: false, weather: false, geocode: false },
  notices: [],
  weatherError: null,
  geoHint: null,
  // Comes only from the route: the Resort step's id, kept on the Resorts step to mark the last resort.
  selectedResortId: null,
  compareIds: [],
  profile: { resortId: null, status: 'loading', data: null },
});

const notices = createNoticeCenter({
  getNotices: () => store.getState().notices,
  setNotices: (list) => store.setState({ notices: list }),
});

// One guard per request family: a newer request aborts the older one and stale results are dropped.
const loadGuard = createLatestGuard();
const profileGuard = createLatestGuard();
// A location the user commits while a geolocation request is pending wins over its late result.
const userCommits = createCommitTracker();

const profiles = createProfileLoader();

let loadedKey = null;
let pendingKey = null;
let lastLoadFailed = false;
// When the finished load of `loadedKey` was started (epoch ms): the data is as old as the request.
let loadedAt = null;

/** The load bookkeeping `needsRefresh` reads. */
const freshness = () => ({ loadedKey, pendingKey, loadedAt, now: Date.now() });

// ---------------------------------------------------------------------------
// Location loading
// ---------------------------------------------------------------------------

const samePlace = (a, b) => Boolean(a && b) && coordKey(a) === coordKey(b);

async function selectLocation(loc, radius = null, { force = false } = {}) {
  // No default location: without one nothing is selected and nothing is requested.
  if (!loc) return;
  const key = loadKey(loc, radius);
  const loaded = key === loadedKey && !lastLoadFailed && pendingKey === null && !isForecastStale(loadedAt, Date.now());
  if (!force && (key === pendingKey || loaded)) return;
  const startedAt = Date.now();

  console.log('[SnowSeer] Location selected:', loc.label, 'lat', loc.lat, 'lon', loc.lon);
  const ticket = loadGuard.next();
  pendingKey = key;
  // The list is emptied below, so going back to the previously loaded search must load it again.
  loadedKey = null;
  closeCompareModal();
  notices.clearScope('load');
  const s = store.getState();
  store.setState({
    location: loc,
    radius,
    coverage: samePlace(s.location, loc) ? s.coverage : null,
    resorts: [],
    forecasts: null,
    roadForecasts: null,
    rows: [],
    weatherError: null,
    loading: { ...s.loading, resorts: true, weather: true },
  });

  try {
    const result = await loadDashboard(loc, { signal: ticket.signal, radiusKm: radius });
    if (!ticket.isCurrent()) return;
    if (result.notice)
      notices.add({ ...result.notice, scope: 'load', origin: 'system', key: `load-${result.notice.kind}` });
    const state = store.getState();
    const rows = rankRows(buildRows(result.resorts, result.forecasts, state.date, state.level, result.roadForecasts));
    store.setState({
      resorts: result.resorts,
      resortSource: result.source,
      coverage: result.coverage,
      forecasts: result.forecasts,
      roadForecasts: result.roadForecasts,
      rows,
      weatherError: result.weatherError,
      compareIds: pruneSelection(state.compareIds, result.resorts),
      loading: { ...state.loading, resorts: false, weather: false },
    });
    loadedKey = key;
    loadedAt = startedAt;
    lastLoadFailed = Boolean(result.weatherError) || result.source === null;
    checkMissingResort();
  } catch (err) {
    if (isAborted(err) || !ticket.isCurrent()) return;
    const state = store.getState();
    store.setState({
      coverage: failedCoverage(radius),
      weatherError: `Could not load resorts and weather (${describeError(err)}).`,
      loading: { ...state.loading, resorts: false, weather: false },
    });
    loadedKey = key;
    loadedAt = startedAt;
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
      store.setState({ location: loc, radius: null, coverage: null });
      els.locationInput.value = loc.label;
    } else {
      goToResults(loc);
    }
  },
  userCommits,
  reverseGeocode,
  clearInput: () => {
    placeSearch.reset(); // the field's text is gone, and so is any search for it
    els.locationInput.value = '';
  },
  focusInput: () => els.locationInput.focus(),
  isFocusFree: () => document.activeElement === null || document.activeElement === document.body,
});

// ---------------------------------------------------------------------------
// Location input (D11): typing previews, committing loads the only match or lists them.
// ---------------------------------------------------------------------------

const placeSearch = createPlaceSearch({
  store,
  userCommits,
  onPick: (place) => {
    userCommits.commit();
    els.locationInput.value = place.label;
    goToResults(place);
  },
});

async function onLocationCommit(text) {
  const query = text.trim();
  placeSearch.cancelPending();
  const { location } = store.getState();
  // "Check conditions" with an empty field (or the current location's own label, e.g. a
  // pre-filled "Sofia (42.6701, 23.3713)" or "My location (…)" from "Use my location") opens the results for that location, or asks for one.
  if (!query || (location && query === location.label)) {
    if (location) {
      userCommits.commit();
      goToResults(location);
    } else els.locationInput.focus();
    return;
  }
  await placeSearch.submit(query);
}

// ---------------------------------------------------------------------------
// Date, level, selection, compare
// ---------------------------------------------------------------------------

function rebuildRows(patch) {
  const next = { ...store.getState(), ...patch };
  store.setState({
    ...patch,
    rows: rankRows(buildRows(next.resorts, next.forecasts, next.date, next.level, next.roadForecasts)),
  });
}

/**
 * After a date change or a return to the tab: a day before today never stays selected, and a stale
 * forecast is fetched again. Safe to call repeatedly; it never touches the search field.
 */
function refreshStaleForecast() {
  const state = store.getState();
  if (PAGES.includes(state.step)) return;
  const date = rollToToday(state.date, todayISO());
  if (date !== state.date) {
    if (state.step !== 'search') {
      // The route carries the date on a result step; onRoute rebuilds the rows and reloads.
      const resortId = state.step === 'resort' ? state.selectedResortId : null;
      nav.go(routeHref({ ...state, date }, state.step, resortId), { replace: true });
      return;
    }
    // No route change on Search: it would reset a search the user is typing.
    rebuildRows({ date });
  }
  if (needsRefresh(state.location, { ...freshness(), radius: state.radius }))
    selectLocation(state.location, state.radius);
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

const searchOf = (state) => ({
  location: state.location,
  date: state.date,
  level: state.level,
  radius: state.radius,
});

/** Hash of a step for the store's current search. */
const routeHref = (state, step, resortId = null) => formatRoute({ step, resortId, search: searchOf(state) });

/**
 * Search commit: the results route for a location with the current date (today if that is past), the
 * level and the distance chosen in the form; onRoute loads it. Committing a location whose last load
 * failed or went stale loads it again.
 */
function goToResults(location) {
  const { date, level } = store.getState();
  const radius = readSearchRadius();
  if (
    retryOnCommit(location, { loadedKey, lastLoadFailed, radius }) ||
    needsRefresh(location, { ...freshness(), radius })
  )
    selectLocation(location, radius);
  const search = { location, date: rollToToday(date, todayISO()), level, radius };
  nav.go(formatRoute({ step: 'resorts', resortId: null, search }));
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
  // A search still running belongs to the screen being left.
  placeSearch.reset();
  // Never overwrite a draft the user is typing.
  if (res.location && res.step === 'search' && els.locationInput.value === '')
    els.locationInput.value = res.location.label;

  const isPage = PAGES.includes(res.step);
  pageFrom = isPage ? res.from : null;
  if (isPage) PAGE_RENDERERS[res.step](els.pageContent[res.step]);

  const state = store.getState();
  if (res.step === 'search') showSearchRadius(res.location ? res.radius : (res.radius ?? state.radius));
  store.setState({
    step: res.step,
    ...(res.location ? { location: res.location, radius: res.radius } : {}),
    ...(res.location && !samePlace(state.location, res.location) ? { coverage: null } : {}),
    selectedResortId: routeSelection(res),
  });
  if (res.date !== state.date || res.level !== state.level) rebuildRows({ date: res.date, level: res.level });
  if (res.load) selectLocation(res.location, res.radius);
  else if (!isPage && needsRefresh(res.location, { ...freshness(), radius: res.radius }))
    selectLocation(res.location, res.radius);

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
  }
}

const nav = createHashNavigator({ win: window, onRoute });

// ---------------------------------------------------------------------------
// Rendering
// ---------------------------------------------------------------------------

const handlers = {
  onPreviewCommit: placeSearch.pick,
  resortHref: (id) => routeHref(store.getState(), 'resort', id),
  onToggleCompare: (id) => store.setState({ compareIds: toggleCompareSelection(store.getState().compareIds, id) }),
  onDismiss: (id) => notices.dismiss(id),
  onPause: (id, reason) => notices.pause(id, reason),
  onResume: (id, reason) => notices.resume(id, reason),
  onFocusLocation: () => els.locationInput.focus(),
  onRetry: () => {
    const { location, radius } = store.getState();
    if (!location) return;
    selectLocation(location, radius, { force: true });
    refreshStaleForecast(); // a Retry after midnight moves the date on too
  },
  // 7-day outlook: on the detail a day button replaces the route (Back does not walk every day).
  onDate: (date) => {
    const state = store.getState();
    if (state.step !== 'resort') {
      rebuildRows({ date });
    } else {
      const current = { step: state.step, resortId: state.selectedResortId, search: { ...searchOf(state), date } };
      nav.go(formatRoute(withStep(current, 'resort', state.selectedResortId)), { replace: true });
    }
    refreshStaleForecast(); // the selected day leaves the route as it is
  },
  onRadius: (km, { fromHint = false } = {}) => {
    const state = store.getState();
    const radius = readRadius(km);
    if (state.step !== 'resorts' || radius === null) return;
    const search = { ...searchOf(state), radius };
    nav.go(formatRoute({ step: 'resorts', resortId: null, search }), { replace: true });
    if (fromHint)
      document.querySelector(`#radius-control [data-radius-km="${radius}"]`)?.focus({ preventScroll: true });
  },
  onSort: (sort) => {
    if (SORT_KEYS.includes(sort)) store.setState({ sort });
  },
};

function render(state) {
  const selectedRow = state.rows.find((r) => r.resort.id === state.selectedResortId);
  renderRoadAlerts(els.roadAlerts, state.loading.weather ? null : (selectedRow?.road ?? null));
  renderSidebar(null, state, handlers);
  renderAlerts(els.alerts, state.loading.weather ? [] : collectAlerts(state.rows));
  renderNotices(els.notices, state, handlers);
  renderToasts(els.toasts, state.notices, handlers);
  renderDecisionCard(els.decision, state, handlers);
  renderWeekTimeline(els.timeline, state, handlers);
  renderScoreHint(els.scoreHint, state);
  renderResortToolbar(state);
  renderBestWeek(bestWeekView(state, todayISO()), {
    href: (id, date) => formatRoute({ step: 'resort', resortId: id, search: { ...searchOf(state), date } }),
  });
  renderResortCards(els.cards, state, handlers);

  const hasSearch = Boolean(state.location);
  renderStepNav(els.stepBar, state, {
    search: routeHref(state, 'search'),
    resorts: hasSearch ? routeHref(state, 'resorts') : null,
    resort:
      hasSearch && state.step === 'resort' && state.selectedResortId
        ? routeHref(state, 'resort', state.selectedResortId)
        : null,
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
  for (const back of Object.values(els.pageBack))
    if (back.getAttribute('href') !== backHref) back.setAttribute('href', backHref);
  const resortsTitle = resortsHeading(state);
  if (els.resortsTitle.textContent !== resortsTitle) els.resortsTitle.textContent = resortsTitle;
  const resortsLeadText = resortsLead(state);
  if (els.resortsLead.textContent !== resortsLeadText) els.resortsLead.textContent = resortsLeadText;
  const status = stepStatusText(state);
  if (els.stepStatus.textContent !== status) els.stepStatus.textContent = status;
  document.title = documentTitle(state);
}

store.subscribe(render);

initSidebar({
  onInput: placeSearch.input,
  onCommit: onLocationCommit,
  onGeolocate: () => {
    placeSearch.reset(); // the click is newer than a running search
    flow.useMyLocation();
  },
  onDate: (date) => {
    rebuildRows({ date });
    refreshStaleForecast();
  },
  onLevel: (level) => {
    if (SKIER_LEVELS.includes(level)) rebuildRows({ level });
  },
  onCompare: openCompare,
});
initResortToolbar({ onRadius: handlers.onRadius, onSort: handlers.onSort });

mountFooter(els.footer, {
  company: COMPANY,
  build: BUILD_INFO,
  year: new Date().getFullYear(),
  urls: ATTRIBUTION_URLS,
});
console.info(`Snow Seer ${formatVersion(BUILD_INFO)}`);

render(store.getState());
nav.start();
watchTabReturn({ onReturn: refreshStaleForecast });
// Startup geolocation only pre-fills, and only when the link carries no location.
if (parseRoute(window.location.hash).search.location === null) flow.start();
