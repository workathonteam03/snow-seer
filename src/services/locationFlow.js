import { GEO_TIMEOUT_MS } from '../config.js';
import { GEO_MESSAGES, classifyGeoError, queryGeoPermission, requestPosition } from '../lib/geolocation.js';

export const positionToLocation = (pos) => {
  const lat = pos.coords.latitude;
  const lon = pos.coords.longitude;
  return { label: `My location (${lat.toFixed(4)}, ${lon.toFixed(4)})`, lat, lon };
};

/**
 * Startup and "Use my location" logic. A success calls `selectLocation(loc, { startup })`;
 * `startup` is false when a click started or joined the request. There is no default location: a failure never selects one.
 * Startup locates only when the permission is already 'granted', so no prompt appears on page load.
 */
export function createLocationFlow({
  store,
  nav,
  notices,
  selectLocation,
  userCommits,
  clearInput,
  focusInput,
  isFocusFree,
  timeoutMs = GEO_TIMEOUT_MS,
  timers,
}) {
  const setLoading = (patch) => store.setState({ loading: { ...store.getState().loading, ...patch } });

  /** The empty state takes focus only when nobody has started interacting. */
  function focusEmptyState() {
    if (store.getState().location == null && isFocusFree()) focusInput();
  }

  /** The pending request, shared: a second caller (a click during startup, a double click) joins it. */
  let inFlight = null;
  /** Id of the shown geo-error warning, dismissed once a position succeeds. */
  let geoErrorId = null;
  /** A click that joined the pending request: its success counts as a click, not a startup success. */
  let clickJoined = false;
  /** True while nothing was committed since the request, or since the click that joined it. */
  let noUserCommitSince;

  function locate({ startup }) {
    if (inFlight) {
      if (!startup) {
        clickJoined = true;
        noUserCommitSince = userCommits.mark();
      }
      return inFlight;
    }
    clickJoined = false;
    inFlight = runLocate({ startup }).finally(() => {
      inFlight = null;
    });
    return inFlight;
  }

  async function runLocate({ startup }) {
    setLoading({ location: true });
    noUserCommitSince = userCommits.mark();
    let pos;
    try {
      pos = await requestPosition({ geolocation: nav?.geolocation, timeoutMs, timers });
    } catch (err) {
      setLoading({ location: false });
      // A location the user committed meanwhile wins: a late failure adds nothing.
      if (!noUserCommitSince()) return;
      const kind = classifyGeoError(err);
      if (kind === 'denied' || kind === 'unsupported') store.setState({ geoHint: kind });
      else if (!startup)
        geoErrorId = notices.add({ key: 'geo-error', kind: 'warning', origin: 'user', message: GEO_MESSAGES[kind] });
      if (startup) focusEmptyState();
      return;
    }
    setLoading({ location: false });
    store.setState({ geoHint: null });
    if (geoErrorId !== null) {
      notices.dismiss(geoErrorId);
      geoErrorId = null;
    }
    if (!noUserCommitSince()) return;
    clearInput();
    store.setState({ locationMatches: null, geocodeError: null });
    selectLocation(positionToLocation(pos), { startup: startup && !clickJoined });
  }

  function onPermissionChange(state) {
    if (state === 'denied') store.setState({ geoHint: 'denied' });
    else if (store.getState().geoHint === 'denied') store.setState({ geoHint: null });
  }

  return {
    async start() {
      const permission = await queryGeoPermission(nav, { onChange: onPermissionChange });
      if (permission === 'granted') {
        await locate({ startup: true });
        return;
      }
      if (permission === 'denied') store.setState({ geoHint: 'denied' });
      focusEmptyState();
    },
    useMyLocation() {
      return locate({ startup: false });
    },
  };
}
