// City search: asks the geocoder (and the "St." / "St" variant), ranks the places and drives the preview list.
import { DEBOUNCE_MS, MIN_QUERY_LEN, GEOCODE_RESULT_COUNT, SKI_RANK_WAIT_MS } from '../config.js';
import { geocodePlaces } from '../api/geocoding.js';
import { ApiError, describeError, isAborted } from '../api/http.js';
import { createLatestGuard } from '../lib/latest.js';
import { debounce } from '../lib/debounce.js';
import { stVariant, mergePlaces, sameNamePlaces, rankPlaces, distinctLabels, searchOutcome } from '../lib/places.js';
import { loadBundledSkiAreas } from './resorts.js';

/** `promise`, or null once `ms` pass or `signal` aborts first. */
function within(promise, ms, signal) {
  if (signal?.aborted) return Promise.resolve(null);
  let done;
  const gaveUp = new Promise((resolve) => {
    const timer = setTimeout(resolve, ms, null);
    const onAbort = () => resolve(null);
    signal?.addEventListener('abort', onAbort, { once: true });
    done = () => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
    };
  });
  return Promise.race([promise, gaveUp]).finally(done);
}

/**
 * Places matching a typed query as `{label, lat, lon}`, ski destinations first. One failed request is
 * tolerated; when all fail, the original query's error is thrown. Without ski data, or when it is not there
 * `SKI_RANK_WAIT_MS` after the geocoder answered, the geocoder order stays.
 */
export async function searchPlaces(
  query,
  { fetchImpl, signal, loadSkiAreas = loadBundledSkiAreas, geocode = geocodePlaces } = {},
) {
  const queries = [query, stVariant(query)].filter(Boolean);
  const skiAreas = Promise.resolve()
    .then(loadSkiAreas)
    .catch(() => null);
  const answers = await Promise.allSettled(queries.map((q) => geocode(q, { fetchImpl, signal })));
  const areas = await within(skiAreas, SKI_RANK_WAIT_MS, signal);
  if (signal?.aborted) throw new ApiError('aborted', 'Request aborted');
  const lists = answers.filter((a) => a.status === 'fulfilled').map((a) => a.value);
  if (!lists.length) throw answers[0].reason;
  const places = sameNamePlaces(mergePlaces(lists), query);
  return distinctLabels(rankPlaces(places, areas).slice(0, GEOCODE_RESULT_COUNT));
}

/**
 * The search box: typing previews the matches in `store`, committing loads the only match, and
 * `onPick(place)` is the one way a place gets loaded. The newest user action wins: typing, a pick or
 * `reset()` drops a running search, and Enter is recorded in `userCommits`.
 */
export function createPlaceSearch({
  store,
  onPick,
  userCommits,
  search = searchPlaces,
  debounceMs = DEBOUNCE_MS,
  minQueryLen = MIN_QUERY_LEN,
}) {
  const guard = createLatestGuard();
  const setLoading = (geocode) => store.setState({ loading: { ...store.getState().loading, geocode } });

  /** Searches and shows the outcome; resolves to the only match, or null (also when stale). */
  async function run(query) {
    const ticket = guard.next();
    setLoading(true);
    store.setState({ geocodeError: null });
    try {
      const places = await search(query, { signal: ticket.signal });
      if (!ticket.isCurrent()) return null;
      const { patch, single } = searchOutcome(query, places);
      store.setState(patch);
      return single;
    } catch (err) {
      if (isAborted(err) || !ticket.isCurrent()) return null;
      store.setState({
        locationMatches: null,
        geocodeError: `Could not reach the geocoding service (${describeError(err)}). Try again.`,
      });
      return null;
    } finally {
      if (ticket.isCurrent()) setLoading(false);
    }
  }

  const debounced = debounce((query) => run(query), debounceMs);

  /** Drops a pending preview and a running search; a late answer writes and picks nothing. */
  function reset() {
    debounced.cancel();
    guard.next();
    setLoading(false);
  }

  function pick(place) {
    reset();
    store.setState({ locationMatches: null, geocodeError: null });
    onPick(place);
  }

  return {
    input(text) {
      const query = text.trim();
      store.setState({ geocodeError: null, locationMatches: null });
      reset(); // a search for older text is void
      if (query.length >= minQueryLen) debounced(query);
    },
    async submit(query) {
      userCommits?.commit();
      debounced.cancel();
      const single = await run(query);
      if (single) pick(single);
    },
    pick,
    reset,
    cancelPending: () => debounced.cancel(),
  };
}
