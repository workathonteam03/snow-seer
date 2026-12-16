import './style.css';
import { DEBOUNCE_MS, MIN_QUERY_LEN } from './config.js';
import { createStore } from './state.js';
import { todayISO } from './lib/dates.js';
import { DEFAULT_LEVEL, SKIER_LEVELS, collectAlerts } from './lib/decision.js';
import { debounce } from './lib/debounce.js';
import { createLatestGuard, createCommitTracker } from './lib/latest.js';
import { toggleCompareSelection, pruneSelection } from './lib/compare.js';
import { rankRows, pickSelection } from './lib/ranking.js';
import { createNoticeCenter } from './lib/noticeCenter.js';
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
};

const store = createStore({
  location: null,
  locationPreview: null,
  geocodeError: null,
  date: todayISO(),
  level: DEFAULT_LEVEL,
  resorts: [],
  resortSource: null,
  forecasts: null,
  rows: [],
  loading: { location: false, resorts: false, weather: false, snowsure: false, geocode: false },
  notices: [],
  weatherError: null,
  geoHint: null,
  selectedResortId: null,
  compareIds: [],
  snowsure: null,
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
// A location the user commits while a geolocation request is pending wins over its late result.
const userCommits = createCommitTracker();

const coordKey = (loc) => `${loc.lat.toFixed(4)},${loc.lon.toFixed(4)}`;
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
    rows: [],
    weatherError: null,
    selectedResortId: null,
    snowsure: null,
    loading: { ...s.loading, resorts: true, weather: true, snowsure: false },
  });

  try {
    const result = await loadDashboard(loc, { signal: ticket.signal });
    if (!ticket.isCurrent()) return;
    if (result.notice) notices.add({ ...result.notice, scope: 'load', origin: 'system', key: `load-${result.notice.kind}` });
    const state = store.getState();
    const rows = rankRows(buildRows(result.resorts, result.forecasts, state.date, state.level));
    store.setState({
      resorts: result.resorts,
      resortSource: result.source,
      forecasts: result.forecasts,
      rows,
      weatherError: result.weatherError,
      compareIds: pruneSelection(state.compareIds, result.resorts),
      loading: { ...state.loading, resorts: false, weather: false },
    });
    loadedKey = key;
    lastLoadFailed = Boolean(result.weatherError) || result.source === null;
    // Auto-select the top-ranked resort (still the current ticket, same synchronous block).
    const topId = pickSelection(rows, null);
    if (topId) selectResort(topId);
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
const flow = createLocationFlow({
  store,
  nav: navigator,
  notices,
  selectLocation,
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
  selectLocation(preview);
}

async function onLocationCommit(text) {
  const query = text.trim();
  debouncedGeocode.cancel();
  if (!query) {
    // "Check conditions" with an empty field shows the results for the loaded location,
    // or asks for a location when there is none yet.
    if (store.getState().location) focusResults();
    else els.locationInput.focus();
    return;
  }
  const place = await geocode(query);
  if (place) commitPreview({ label: place.label, lat: place.lat, lon: place.lon });
}

// ---------------------------------------------------------------------------
// Date, level, selection, compare
// ---------------------------------------------------------------------------

function rebuildRows(patch) {
  const next = { ...store.getState(), ...patch };
  store.setState({ ...patch, rows: rankRows(buildRows(next.resorts, next.forecasts, next.date, next.level)) });
  refreshSnowSure();
}

async function refreshSnowSure() {
  const state = store.getState();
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

function selectResort(id) {
  store.setState({ selectedResortId: id });
  refreshSnowSure();
}

function openCompare() {
  const { compareIds, rows, date } = store.getState();
  if (compareIds.length !== 2) return;
  const selected = compareIds.map((id) => rows.find((r) => r.resort.id === id)).filter(Boolean);
  if (selected.length !== 2) return;
  openCompareModal(els.modalRoot, selected, { date, returnFocusTo: els.compareButton });
}

const scrollBehavior = () => (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth');

/** Scroll an element into view and move focus to a target (headings carry tabindex="-1"). */
function revealAndFocus(sectionId, focusId) {
  const section = document.getElementById(sectionId);
  section?.scrollIntoView({ behavior: scrollBehavior(), block: 'start' });
  document.getElementById(focusId)?.focus({ preventScroll: true });
}

/** D7: bring the decision card into view and focus its heading. */
function focusResults() {
  revealAndFocus('decision-card', 'decision-title');
}

// ---------------------------------------------------------------------------
// Rendering
// ---------------------------------------------------------------------------

const handlers = {
  onPreviewCommit: commitPreview,
  onSelect: selectResort,
  onToggleCompare: (id) => store.setState({ compareIds: toggleCompareSelection(store.getState().compareIds, id) }),
  onDismiss: (id) => notices.dismiss(id),
  onPause: (id, reason) => notices.pause(id, reason),
  onResume: (id, reason) => notices.resume(id, reason),
  onFocusLocation: () => els.locationInput.focus(),
  onRetry: () => {
    const { location } = store.getState();
    if (location) selectLocation(location, { force: true });
  },
  // D8: "Compare resorts →" scrolls to the ranked list and focuses its heading.
  onShowList: () => revealAndFocus('resorts', 'resorts-title'),
  // 7-day outlook: a day button re-ranks every resort for that date.
  onDate: (date) => rebuildRows({ date }),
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
  renderSnowsureCard(els.snowsure, state);
  renderResortCards(els.cards, state, handlers);
  renderTable(els.table, state, handlers);
  renderSourcePill(els.source, state.resortSource, state.rows.length);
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

render(store.getState());
flow.start();
