import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { searchPlaces, createPlaceSearch } from '../src/services/placeSearch.js';
import { createStore } from '../src/state.js';
import { ApiError } from '../src/api/http.js';
import { createCommitTracker } from '../src/lib/latest.js';
import { createNoticeCenter } from '../src/lib/noticeCenter.js';
import { createLocationFlow } from '../src/services/locationFlow.js';
import { SKI_RANK_WAIT_MS } from '../src/config.js';
import { routedFetch, jsonResponse } from './helpers/fakeFetch.js';

let nextId = 1;
const hit = (name, admin1, country, latitude, longitude) => ({
  id: nextId++,
  name,
  admin1,
  country,
  latitude,
  longitude,
});

const VAIL_AZ = hit('Vail', 'Arizona', 'United States', 32.0479, -110.7112);
const VAIL_CO = hit('Vail', 'Colorado', 'United States', 39.6403, -106.3742);
const RESPONSES = {
  Vail: [VAIL_AZ, VAIL_CO, hit('Vailoa', 'Atua', 'Samoa', -13.9, -171.6)],
  Queenstown: [
    hit('Queenstown', 'Eastern Cape', 'South Africa', -31.8976, 26.8753),
    hit('Queenstown', 'Otago', 'New Zealand', -45.0312, 168.6626),
  ],
  'St. Anton': [
    hit('St. Anton', 'Appenzell Innerrhoden', 'Switzerland', 47.414, 9.522),
    hit('St. Antoni', 'Fribourg', 'Switzerland', 46.82, 7.26),
  ],
  'St Anton': [
    hit('Saint Anton', 'Tyrol', 'Austria', 47.129, 10.268),
    hit('St Anton Heliport', 'Tyrol', 'Austria', 47.13, 10.27),
  ],
  'St. Moritz': [
    hit('St. Moritz', 'Grisons', 'Switzerland', 46.4994, 9.8433),
    hit('St. Moritz-Bad', 'Grisons', 'Switzerland', 46.489, 9.829),
  ],
  Innsbruck: [
    hit('Innsbruck', 'Tyrol', 'Austria', 47.2627, 11.3945),
    hit('Innsbruck Airport', 'Tyrol', 'Austria', 47.26, 11.34),
  ],
  Munich: [hit('Munich', 'Bavaria', 'Germany', 48.1374, 11.5755)],
};

const geocoder = (responses = RESPONSES) =>
  routedFetch({
    geocoding: (url) => {
      const results = responses[new URL(url).searchParams.get('name')];
      return jsonResponse(results ? { results } : {});
    },
  });
const askedNames = (fetchImpl) => fetchImpl.calls.map((c) => new URL(c.url).searchParams.get('name'));
const NEAR_VAIL_AND_QUEENSTOWN = [
  { lat: 39.64, lon: -106.37 },
  { lat: -45.09, lon: 168.81 },
];
const run = (query, over = {}) =>
  searchPlaces(query, { fetchImpl: geocoder(), loadSkiAreas: async () => NEAR_VAIL_AND_QUEENSTOWN, ...over });
const labels = (places) => places.map((p) => p.label);

describe('searchPlaces', () => {
  it('Vail ranks Colorado first', async () => {
    expect(await run('Vail')).toEqual([
      { label: 'Vail, Colorado, United States', lat: 39.6403, lon: -106.3742 },
      { label: 'Vail, Arizona, United States', lat: 32.0479, lon: -110.7112 },
    ]);
  });

  it('Queenstown ranks New Zealand first', async () => {
    expect(labels(await run('Queenstown'))).toEqual([
      'Queenstown, Otago, New Zealand',
      'Queenstown, Eastern Cape, South Africa',
    ]);
  });

  it('St. Anton also asks for St Anton and lists the Tyrol town', async () => {
    const fetchImpl = geocoder();
    const res = await run('St. Anton', { fetchImpl });
    expect(askedNames(fetchImpl)).toEqual(['St. Anton', 'St Anton']);
    expect(labels(res)).toEqual(['St. Anton, Appenzell Innerrhoden, Switzerland', 'Saint Anton, Tyrol, Austria']);
  });

  it('St Moritz finds St. Moritz via the variant', async () => {
    expect(labels(await run('St Moritz'))).toEqual(['St. Moritz, Grisons, Switzerland']);
  });

  it('Innsbruck keeps only the same-name match', async () => {
    expect(labels(await run('Innsbruck'))).toEqual(['Innsbruck, Tyrol, Austria']);
  });

  it('Munich asks one request only', async () => {
    const fetchImpl = geocoder();
    await run('Munich', { fetchImpl });
    expect(askedNames(fetchImpl)).toEqual(['Munich']);
  });

  it('one failing request still returns the other matches', async () => {
    const geocode = async (q) => {
      if (q === 'St Anton') throw new ApiError('http', 'HTTP 500', 500);
      return [{ id: 1, name: 'St. Anton', label: 'St. Anton', lat: 1, lon: 2 }];
    };
    expect(labels(await run('St. Anton', { geocode }))).toEqual(['St. Anton']);
  });

  it('all requests failing rejects with the original ApiError', async () => {
    const original = new ApiError('http', 'HTTP 500', 500);
    const geocode = async (q) => {
      throw q === 'St. Anton' ? original : new ApiError('network', 'down');
    };
    await expect(run('St. Anton', { geocode })).rejects.toBe(original);
  });

  it('a failing ski-area loader keeps geocoder order', async () => {
    const loadSkiAreas = async () => {
      throw new Error('chunk failed');
    };
    expect(labels(await run('Vail', { loadSkiAreas }))).toEqual([
      'Vail, Arizona, United States',
      'Vail, Colorado, United States',
    ]);
  });

  it('an aborted signal rejects as aborted', async () => {
    const controller = new AbortController();
    const geocode = async () => {
      controller.abort();
      return [];
    };
    await expect(run('Vail', { geocode, signal: controller.signal })).rejects.toMatchObject({ kind: 'aborted' });
  });

  it('ski data that never loads stops ranking the search after a short wait', async () => {
    vi.useFakeTimers();
    try {
      let res = null;
      run('Vail', { loadSkiAreas: () => new Promise(() => {}) }).then((places) => (res = places));
      await vi.advanceTimersByTimeAsync(SKI_RANK_WAIT_MS - 1);
      expect(res).toBeNull();
      await vi.advanceTimersByTimeAsync(1);
      expect(labels(res)).toEqual(['Vail, Arizona, United States', 'Vail, Colorado, United States']);
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it('an abort ends the wait for ski data at once', async () => {
    const controller = new AbortController();
    const pending = run('Vail', {
      loadSkiAreas: () => new Promise(() => {}),
      geocode: async () => [],
      signal: controller.signal,
    });
    setTimeout(() => controller.abort(), 0);
    await expect(pending).rejects.toMatchObject({ kind: 'aborted' });
  });

  it('caps the list at 10', async () => {
    const geocode = async () =>
      Array.from({ length: 12 }, (_, i) => ({ id: i, name: 'Town', label: `Town ${i}`, lat: i, lon: 0 }));
    expect(await run('Town', { geocode })).toHaveLength(10);
  });
});

describe('createPlaceSearch', () => {
  const A = { label: 'Vail, Colorado', lat: 39.6, lon: -106.4 };
  const B = { label: 'Vail, Arizona', lat: 32, lon: -110.7 };
  const HERE = { label: 'Innsbruck', lat: 47.27, lon: 11.4 };

  const setup = (search) => {
    const store = createStore({
      location: HERE,
      locationMatches: null,
      geocodeError: null,
      loading: { geocode: false, resorts: false },
    });
    const onPick = vi.fn();
    return { store, onPick, search, placeSearch: createPlaceSearch({ store, onPick, search }) };
  };
  const deferred = () => {
    let resolve;
    const promise = new Promise((r) => {
      resolve = r;
    });
    return { promise, resolve };
  };

  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('input debounces and previews the list', async () => {
    const answer = deferred();
    const { store, onPick, search, placeSearch } = setup(vi.fn(() => answer.promise));
    placeSearch.input('Va');
    placeSearch.input(' Vail ');
    await vi.advanceTimersByTimeAsync(599);
    expect(search).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(search).toHaveBeenCalledTimes(1);
    expect(search.mock.calls[0][0]).toBe('Vail');
    expect(store.getState().loading.geocode).toBe(true);
    answer.resolve([A, B]);
    await vi.advanceTimersByTimeAsync(0);
    expect(store.getState().locationMatches).toEqual({ query: 'Vail', places: [A, B] });
    expect(store.getState().loading).toEqual({ geocode: false, resorts: false });
    expect(store.getState().location).toBe(HERE);
    expect(onPick).not.toHaveBeenCalled();
  });

  it('input below 2 characters clears and cancels', async () => {
    const { store, search, placeSearch } = setup(vi.fn());
    store.setState({
      locationMatches: { query: 'Va', places: [A] },
      geocodeError: 'x',
      loading: { geocode: true, resorts: false },
    });
    placeSearch.input('Va');
    placeSearch.input('V');
    await vi.advanceTimersByTimeAsync(1000);
    expect(search).not.toHaveBeenCalled();
    expect(store.getState()).toMatchObject({ locationMatches: null, geocodeError: null, loading: { geocode: false } });
  });

  it('a newer input drops the older answer', async () => {
    const first = deferred();
    const { store, onPick, placeSearch } = setup(vi.fn().mockReturnValueOnce(first.promise).mockResolvedValueOnce([B]));
    const submitted = placeSearch.submit('Vai');
    placeSearch.input('Vail');
    await vi.advanceTimersByTimeAsync(600);
    first.resolve([A]);
    await submitted;
    expect(store.getState().locationMatches).toEqual({ query: 'Vail', places: [B] });
    expect(onPick).not.toHaveBeenCalled();
  });

  it('typing after Enter drops the Enter answer at once', async () => {
    const answer = deferred();
    const { store, onPick, placeSearch } = setup(vi.fn(() => answer.promise));
    const submitted = placeSearch.submit('Davos');
    placeSearch.input('Zermatt');
    expect(store.getState().loading.geocode).toBe(false);
    answer.resolve([A]);
    await submitted;
    expect(onPick).not.toHaveBeenCalled();
    expect(store.getState().locationMatches).toBeNull();
  });

  it('reset drops a pending Enter and a pending preview', async () => {
    const answer = deferred();
    const { store, onPick, search, placeSearch } = setup(vi.fn(() => answer.promise));
    const submitted = placeSearch.submit('Davos');
    placeSearch.reset();
    expect(store.getState().loading.geocode).toBe(false);
    answer.resolve([A]);
    await submitted;
    placeSearch.input('Zermatt');
    placeSearch.reset();
    await vi.advanceTimersByTimeAsync(1000);
    expect(search).toHaveBeenCalledTimes(1);
    expect(onPick).not.toHaveBeenCalled();
    expect(store.getState().locationMatches).toBeNull();
  });

  /** The search box and the location flow on one store and one commit tracker, as main.js wires them. */
  const withGeolocation = () => {
    const userCommits = createCommitTracker();
    const store = createStore({
      location: null,
      locationMatches: null,
      geocodeError: null,
      loading: { geocode: false, location: false },
      notices: [],
      geoHint: null,
    });
    const positions = [];
    const nav = {
      permissions: { query: async () => Object.assign(new EventTarget(), { state: 'granted' }) },
      geolocation: { getCurrentPosition: (ok) => positions.push(ok) },
    };
    const selectLocation = vi.fn();
    const placeSearch = createPlaceSearch({ store, onPick: vi.fn(), search: async () => [A, B], userCommits });
    const flow = createLocationFlow({
      store,
      nav,
      notices: createNoticeCenter({
        getNotices: () => store.getState().notices,
        setNotices: (n) => store.setState({ notices: n }),
      }),
      selectLocation,
      userCommits,
      clearInput: () => placeSearch.reset(),
      focusInput: vi.fn(),
      isFocusFree: () => true,
    });
    const locate = () => positions[0]({ coords: { latitude: 47.3, longitude: 11.4 } });
    return { store, placeSearch, flow, selectLocation, locate };
  };

  it('a late startup position leaves the list the user got from Enter', async () => {
    const { store, placeSearch, flow, selectLocation, locate } = withGeolocation();
    const started = flow.start();
    await vi.advanceTimersByTimeAsync(0);
    await placeSearch.submit('Vail');
    locate();
    await started;
    expect(store.getState().locationMatches).toEqual({ query: 'Vail', places: [A, B] });
    expect(selectLocation).not.toHaveBeenCalled();
  });

  it('"Use my location" clicked after Enter still wins when it joins the startup request', async () => {
    const { placeSearch, flow, selectLocation, locate } = withGeolocation();
    const started = flow.start();
    await vi.advanceTimersByTimeAsync(0);
    await placeSearch.submit('Vail');
    const clicked = flow.useMyLocation();
    locate();
    await Promise.all([started, clicked]);
    expect(selectLocation).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ lat: 47.3 }), { startup: false });
  });

  it('submit with several matches shows the list and picks nothing', async () => {
    const answer = deferred();
    const { store, onPick, placeSearch } = setup(vi.fn(() => answer.promise));
    const submitted = placeSearch.submit('Vail');
    expect(store.getState().loading.geocode).toBe(true);
    answer.resolve([A, B]);
    await submitted;
    expect(store.getState().loading.geocode).toBe(false);
    expect(store.getState().locationMatches).toEqual({ query: 'Vail', places: [A, B] });
    expect(store.getState().location).toBe(HERE);
    expect(onPick).not.toHaveBeenCalled();
  });

  it('cancelPending cancels a pending debounce only', async () => {
    const { store, search, placeSearch } = setup(vi.fn());
    placeSearch.input('Vail');
    store.setState({ locationMatches: { query: 'Va', places: [A] }, loading: { geocode: true, resorts: false } });
    placeSearch.cancelPending();
    await vi.advanceTimersByTimeAsync(1000);
    expect(search).not.toHaveBeenCalled();
    expect(store.getState().locationMatches).toEqual({ query: 'Va', places: [A] });
    expect(store.getState().loading.geocode).toBe(true);
  });

  it('submit with one match picks it', async () => {
    const { store, onPick, placeSearch } = setup(vi.fn(async () => [A]));
    await placeSearch.submit('Vail');
    expect(onPick).toHaveBeenCalledExactlyOnceWith(A);
    expect(store.getState().locationMatches).toBeNull();
    expect(store.getState().loading.geocode).toBe(false);
  });

  it('no match sets the not-found error', async () => {
    const { store, onPick, placeSearch } = setup(vi.fn(async () => []));
    await placeSearch.submit('xyz');
    expect(store.getState().geocodeError).toBe('No place found for "xyz".');
    expect(onPick).not.toHaveBeenCalled();
  });

  it('all requests failing sets the service error', async () => {
    const { store, onPick, placeSearch } = setup(
      vi.fn(async () => {
        throw new ApiError('network', 'down');
      }),
    );
    await placeSearch.submit('Vail');
    expect(store.getState().geocodeError).toBe('Could not reach the geocoding service (network error). Try again.');
    expect(store.getState().loading.geocode).toBe(false);
    expect(onPick).not.toHaveBeenCalled();
  });

  it('pick clears the list and calls onPick', async () => {
    const answer = deferred();
    const { store, onPick, search, placeSearch } = setup(vi.fn(() => answer.promise));
    const submitted = placeSearch.submit('Vail');
    placeSearch.input('Vail');
    store.setState({ locationMatches: { query: 'Vail', places: [A, B] } });
    placeSearch.pick(B);
    expect(onPick).toHaveBeenCalledExactlyOnceWith(B);
    expect(store.getState()).toMatchObject({ locationMatches: null, geocodeError: null, loading: { geocode: false } });
    await vi.advanceTimersByTimeAsync(1000);
    answer.resolve([A]);
    await submitted;
    expect(search).toHaveBeenCalledTimes(1);
    expect(store.getState().locationMatches).toBeNull();
    expect(onPick).toHaveBeenCalledTimes(1);
  });
});
