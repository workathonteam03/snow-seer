import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createStore } from '../src/state.js';
import { createNoticeCenter } from '../src/lib/noticeCenter.js';
import { createCommitTracker } from '../src/lib/latest.js';
import { GEO_MESSAGES } from '../src/lib/geolocation.js';
import { createLocationFlow, locationLabel } from '../src/services/locationFlow.js';

const POS = { coords: { latitude: 48.13718, longitude: 11.57549 } };

/** A fake geolocation whose next answers are queued: 'ok', { code }, or 'hang'. */
function fakeGeolocation(answers = []) {
  const pending = [];
  const getCurrentPosition = vi.fn((ok, fail) => {
    const answer = answers.length ? answers.shift() : 'hang';
    if (answer === 'ok') ok(POS);
    else if (answer === 'hang') pending.push({ ok, fail });
    else fail(answer);
  });
  return { getCurrentPosition, pending };
}

function fakeNav({ permission = 'prompt', answers = [], geolocation = true } = {}) {
  const status = new EventTarget();
  status.state = permission;
  const nav = {};
  if (permission !== 'unknown') nav.permissions = { query: async () => status };
  if (geolocation) nav.geolocation = fakeGeolocation(answers);
  return { nav, status };
}

let store;
let notices;
let deps;

function setup(navOptions) {
  const { nav, status } = fakeNav(navOptions);
  store = createStore({
    location: null,
    locationMatches: { query: 'P', places: [{ label: 'P', lat: 1, lon: 1 }] },
    geocodeError: 'old',
    loading: { location: false, resorts: false, weather: false, geocode: false },
    notices: [],
    geoHint: null,
  });
  notices = createNoticeCenter({
    getNotices: () => store.getState().notices,
    setNotices: (n) => store.setState({ notices: n }),
  });
  deps = {
    store,
    nav,
    notices,
    selectLocation: vi.fn(),
    userCommits: createCommitTracker(),
    reverseGeocode: vi.fn(async () => null),
    clearInput: vi.fn(),
    focusInput: vi.fn(),
    isFocusFree: vi.fn(() => true),
    timeoutMs: 8000,
  };
  return { flow: createLocationFlow(deps), nav, status };
}

const flush = () => vi.advanceTimersByTimeAsync(0);

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  notices?.dispose();
  vi.useRealTimers();
});

describe('startup', () => {
  it('with prompt makes no request, selects nothing and focuses the input', async () => {
    const { flow, nav } = setup({ permission: 'prompt' });
    await flow.start();
    expect(nav.geolocation.getCurrentPosition).not.toHaveBeenCalled();
    expect(deps.selectLocation).not.toHaveBeenCalled();
    expect(store.getState().location).toBeNull();
    expect(deps.focusInput).toHaveBeenCalledTimes(1);
  });

  it('with unknown (no Permissions API) behaves the same', async () => {
    const { flow, nav } = setup({ permission: 'unknown' });
    await flow.start();
    expect(nav.geolocation.getCurrentPosition).not.toHaveBeenCalled();
    expect(deps.selectLocation).not.toHaveBeenCalled();
    expect(deps.focusInput).toHaveBeenCalledTimes(1);
  });

  it('with denied sets the denied hint, makes no request and adds no notice', async () => {
    const { flow, nav } = setup({ permission: 'denied' });
    await flow.start();
    expect(store.getState().geoHint).toBe('denied');
    expect(nav.geolocation.getCurrentPosition).not.toHaveBeenCalled();
    expect(store.getState().notices).toEqual([]);
    expect(deps.selectLocation).not.toHaveBeenCalled();
  });

  it('with granted and the lookup finds no name keeps "My location (…)"', async () => {
    const { flow } = setup({ permission: 'granted', answers: ['ok'] });
    await flow.start();
    expect(deps.selectLocation).toHaveBeenCalledWith(
      { label: 'My location (48.1372, 11.5755)', lat: 48.13718, lon: 11.57549 },
      { startup: true },
    );
    expect(deps.reverseGeocode).toHaveBeenCalledTimes(1);
    expect(deps.reverseGeocode).toHaveBeenCalledWith(48.13718, 11.57549);
    expect(deps.clearInput).toHaveBeenCalled();
    expect(store.getState().locationMatches).toBeNull();
    expect(store.getState().geocodeError).toBeNull();
    expect(deps.focusInput).not.toHaveBeenCalled();
  });

  for (const code of [2, 3]) {
    it(`with granted and code ${code} leaves location null, adds no notice and focuses`, async () => {
      const { flow } = setup({ permission: 'granted', answers: [{ code }] });
      await flow.start();
      expect(deps.selectLocation).not.toHaveBeenCalled();
      expect(store.getState().location).toBeNull();
      expect(store.getState().notices).toEqual([]);
      expect(store.getState().geoHint).toBeNull();
      expect(deps.focusInput).toHaveBeenCalledTimes(1);
    });
  }

  it('with granted and code 1 sets only the denied hint', async () => {
    const { flow } = setup({ permission: 'granted', answers: [{ code: 1 }] });
    await flow.start();
    expect(store.getState().geoHint).toBe('denied');
    expect(store.getState().notices).toEqual([]);
    expect(deps.selectLocation).not.toHaveBeenCalled();
  });

  it('with granted and the app timeout leaves location null', async () => {
    const { flow } = setup({ permission: 'granted' });
    const done = flow.start();
    await vi.advanceTimersByTimeAsync(8000);
    await done;
    expect(deps.selectLocation).not.toHaveBeenCalled();
    expect(store.getState().notices).toEqual([]);
  });

  it('does not focus when focus is not free', async () => {
    const { flow } = setup({ permission: 'prompt' });
    deps.isFocusFree.mockReturnValue(false);
    await flow.start();
    expect(deps.focusInput).not.toHaveBeenCalled();
  });
});

describe('Use my location button', () => {
  it('code 1 sets the denied hint; three clicks leave 0 notices', async () => {
    const { flow } = setup({ answers: [{ code: 1 }, { code: 1 }, { code: 1 }] });
    for (let i = 0; i < 3; i++) await flow.useMyLocation();
    expect(store.getState().geoHint).toBe('denied');
    expect(store.getState().notices).toEqual([]);
    expect(deps.selectLocation).not.toHaveBeenCalled();
  });

  it('code 2 adds the unavailable warning with origin user', async () => {
    const { flow } = setup({ answers: [{ code: 2 }] });
    await flow.useMyLocation();
    expect(store.getState().notices).toMatchObject([
      { key: 'geo-error', kind: 'warning', origin: 'user', message: GEO_MESSAGES.unavailable },
    ]);
    expect(deps.selectLocation).not.toHaveBeenCalled();
  });

  it('code 3 adds "Took too long, try again"', async () => {
    const { flow } = setup({ answers: [{ code: 3 }] });
    await flow.useMyLocation();
    expect(store.getState().notices.map((n) => n.message)).toEqual(['Took too long, try again']);
  });

  it('the app timeout gives the timeout message', async () => {
    const { flow } = setup();
    const done = flow.useMyLocation();
    await vi.advanceTimersByTimeAsync(8000);
    await done;
    expect(store.getState().notices.map((n) => n.message)).toEqual([GEO_MESSAGES.timeout]);
  });

  it('three code-2 failures in a row give one notice with pulse 2', async () => {
    const { flow } = setup({ answers: [{ code: 2 }, { code: 2 }, { code: 2 }] });
    for (let i = 0; i < 3; i++) await flow.useMyLocation();
    expect(store.getState().notices).toHaveLength(1);
    expect(store.getState().notices[0].pulse).toBe(2);
  });

  it('code 2 then code 3 gives one geo-error notice with the timeout text', async () => {
    const { flow } = setup({ answers: [{ code: 2 }, { code: 3 }] });
    await flow.useMyLocation();
    await flow.useMyLocation();
    expect(store.getState().notices).toHaveLength(1);
    expect(store.getState().notices[0]).toMatchObject({ key: 'geo-error', message: GEO_MESSAGES.timeout });
  });

  it('unsupported sets the unsupported hint', async () => {
    const { flow } = setup({ geolocation: false });
    await flow.useMyLocation();
    expect(store.getState().geoHint).toBe('unsupported');
    expect(store.getState().notices).toEqual([]);
  });

  it('success after denied clears the hint', async () => {
    const { flow } = setup({ answers: [{ code: 1 }, 'ok'] });
    await flow.useMyLocation();
    expect(store.getState().geoHint).toBe('denied');
    await flow.useMyLocation();
    expect(store.getState().geoHint).toBeNull();
    expect(deps.selectLocation).toHaveBeenCalledTimes(1);
  });

  it('a click success reports startup: false', async () => {
    const { flow } = setup({ answers: ['ok'] });
    await flow.useMyLocation();
    expect(deps.selectLocation).toHaveBeenCalledWith(expect.objectContaining({ lat: 48.13718 }), { startup: false });
  });

  it('a user commit during the request: a late failure adds nothing, a late success skips selectLocation', async () => {
    const { flow, nav } = setup();
    let done = flow.useMyLocation();
    deps.userCommits.commit();
    nav.geolocation.pending.shift().fail({ code: 2 });
    await done;
    expect(store.getState().notices).toEqual([]);

    done = flow.useMyLocation();
    deps.userCommits.commit();
    nav.geolocation.pending.shift().ok(POS);
    await done;
    expect(deps.selectLocation).not.toHaveBeenCalled();
    expect(deps.clearInput).not.toHaveBeenCalled();
  });

  it('loading.location is true while pending and false after', async () => {
    const { flow, nav } = setup();
    const done = flow.useMyLocation();
    expect(store.getState().loading.location).toBe(true);
    nav.geolocation.pending.shift().ok(POS);
    await done;
    expect(store.getState().loading.location).toBe(false);
  });

  it('a success dismisses an earlier geo-error warning', async () => {
    const { flow } = setup({ answers: [{ code: 2 }, 'ok'] });
    await flow.useMyLocation();
    expect(store.getState().notices).toHaveLength(1);
    await flow.useMyLocation();
    expect(store.getState().notices).toEqual([]);
    expect(deps.selectLocation).toHaveBeenCalledTimes(1);
  });

  it('a second click while a request is pending joins it instead of starting another', async () => {
    const { flow, nav } = setup();
    const first = flow.useMyLocation();
    const second = flow.useMyLocation();
    expect(nav.geolocation.getCurrentPosition).toHaveBeenCalledTimes(1);
    nav.geolocation.pending.shift().ok(POS);
    await Promise.all([first, second]);
    expect(deps.selectLocation).toHaveBeenCalledTimes(1);
    expect(store.getState().loading.location).toBe(false);
  });
});

describe('startup and a button click overlapping', () => {
  /** A permission query that resolves only when the test says so. */
  function deferredPermission(nav, state) {
    let release;
    const gate = new Promise((r) => {
      release = r;
    });
    const status = new EventTarget();
    status.state = state;
    nav.permissions = { query: () => gate.then(() => status) };
    return () => release();
  }

  it('a click during the pending permission query makes exactly one request; loading stays true until it settles', async () => {
    const { flow, nav } = setup({ permission: 'granted' });
    const release = deferredPermission(nav, 'granted');
    const started = flow.start();
    await flush();
    const clicked = flow.useMyLocation();
    expect(store.getState().loading.location).toBe(true);
    release();
    await flush();
    expect(nav.geolocation.getCurrentPosition).toHaveBeenCalledTimes(1);
    expect(store.getState().loading.location).toBe(true);
    nav.geolocation.pending.shift().ok(POS);
    await Promise.all([started, clicked]);
    expect(deps.selectLocation).toHaveBeenCalledTimes(1);
    expect(deps.selectLocation).toHaveBeenCalledWith(expect.objectContaining({ lat: 48.13718 }), { startup: false });
    expect(store.getState().loading.location).toBe(false);
  });

  it('a click joining a pending startup request makes its success a click success', async () => {
    const { flow, nav } = setup({ permission: 'granted' });
    const started = flow.start();
    await flush();
    expect(nav.geolocation.getCurrentPosition).toHaveBeenCalledTimes(1);
    const clicked = flow.useMyLocation();
    nav.geolocation.pending.shift().ok(POS);
    await Promise.all([started, clicked]);
    expect(nav.geolocation.getCurrentPosition).toHaveBeenCalledTimes(1);
    expect(deps.selectLocation).toHaveBeenCalledTimes(1);
    expect(deps.selectLocation).toHaveBeenCalledWith(expect.objectContaining({ lat: 48.13718 }), { startup: false });
  });

  it('a failed click during startup is reported once and selects nothing', async () => {
    const { flow, nav } = setup({ permission: 'granted' });
    const release = deferredPermission(nav, 'granted');
    const started = flow.start();
    await flush();
    const clicked = flow.useMyLocation();
    release();
    await flush();
    expect(nav.geolocation.getCurrentPosition).toHaveBeenCalledTimes(1);
    nav.geolocation.pending.shift().fail({ code: 2 });
    await Promise.all([started, clicked]);
    expect(store.getState().notices.map((n) => n.message)).toEqual([GEO_MESSAGES.unavailable]);
    expect(deps.selectLocation).not.toHaveBeenCalled();
    expect(store.getState().loading.location).toBe(false);
  });
});

describe('permission change', () => {
  it('to granted clears the denied hint and does not locate', async () => {
    const { flow, nav, status } = setup({ permission: 'denied' });
    await flow.start();
    expect(store.getState().geoHint).toBe('denied');
    status.state = 'granted';
    status.dispatchEvent(new Event('change'));
    await flush();
    expect(store.getState().geoHint).toBeNull();
    expect(nav.geolocation.getCurrentPosition).not.toHaveBeenCalled();
  });

  it('to denied sets the hint', async () => {
    const { flow, status } = setup({ permission: 'prompt' });
    await flow.start();
    status.state = 'denied';
    status.dispatchEvent(new Event('change'));
    expect(store.getState().geoHint).toBe('denied');
  });

  it('to prompt does not clear an unsupported hint', async () => {
    const { flow, status } = setup({ permission: 'prompt', geolocation: false });
    await flow.start();
    await flow.useMyLocation();
    status.state = 'prompt';
    status.dispatchEvent(new Event('change'));
    expect(store.getState().geoHint).toBe('unsupported');
  });
});

describe('nearest town lookup', () => {
  const deferred = () => {
    let resolve;
    const promise = new Promise((r) => (resolve = r));
    return { promise, resolve };
  };

  it('names the nearest town on startup and on a click', async () => {
    let made = setup({ permission: 'granted', answers: ['ok'] });
    deps.reverseGeocode.mockResolvedValue('Munich');
    await made.flow.start();
    expect(deps.selectLocation).toHaveBeenCalledWith(
      { label: 'Munich (48.1372, 11.5755)', lat: 48.13718, lon: 11.57549 },
      { startup: true },
    );
    made = setup({ answers: ['ok'] });
    deps.reverseGeocode.mockResolvedValue('Munich');
    await made.flow.useMyLocation();
    expect(deps.selectLocation).toHaveBeenCalledWith(expect.objectContaining({ label: 'Munich (48.1372, 11.5755)' }), {
      startup: false,
    });
  });

  it('a user commit during the lookup wins', async () => {
    const { flow, nav } = setup();
    const lookup = deferred();
    deps.reverseGeocode.mockReturnValue(lookup.promise);
    const done = flow.useMyLocation();
    nav.geolocation.pending.shift().ok(POS);
    await flush();
    deps.userCommits.commit();
    lookup.resolve('Munich');
    await done;
    expect(deps.selectLocation).not.toHaveBeenCalled();
    expect(deps.clearInput).not.toHaveBeenCalled();
  });

  it('a rejected lookup falls back to "My location (…)" without a notice', async () => {
    const { flow } = setup({ answers: ['ok'] });
    deps.reverseGeocode.mockRejectedValue(new Error('boom'));
    await flow.useMyLocation();
    expect(deps.selectLocation).toHaveBeenCalledWith(
      expect.objectContaining({ label: 'My location (48.1372, 11.5755)' }),
      { startup: false },
    );
    expect(store.getState().notices).toEqual([]);
  });

  it('a lookup that gives null after a delay falls back', async () => {
    const { flow } = setup({ answers: ['ok'] });
    deps.reverseGeocode.mockImplementation(() => new Promise((r) => setTimeout(() => r(null), 3000)));
    const done = flow.useMyLocation();
    await vi.advanceTimersByTimeAsync(3000);
    await done;
    expect(deps.selectLocation).toHaveBeenCalledWith(
      expect.objectContaining({ label: 'My location (48.1372, 11.5755)' }),
      { startup: false },
    );
  });

  it('loading.location stays true until the lookup settles', async () => {
    const { flow, nav } = setup();
    const lookup = deferred();
    deps.reverseGeocode.mockReturnValue(lookup.promise);
    const done = flow.useMyLocation();
    nav.geolocation.pending.shift().ok(POS);
    await flush();
    expect(store.getState().loading.location).toBe(true);
    lookup.resolve('Munich');
    await done;
    expect(store.getState().loading.location).toBe(false);
  });

  it('makes one lookup per locate, even when a click joins', async () => {
    const { flow, nav } = setup({ permission: 'granted' });
    const started = flow.start();
    await flush();
    const click = flow.useMyLocation();
    nav.geolocation.pending.shift().ok(POS);
    await Promise.all([started, click]);
    expect(deps.reverseGeocode).toHaveBeenCalledTimes(1);
  });

  it('makes no lookup when the position fails', async () => {
    const { flow } = setup({ answers: [{ code: 1 }] });
    await flow.useMyLocation();
    expect(deps.reverseGeocode).not.toHaveBeenCalled();
  });
});

describe('locationLabel', () => {
  it('uses the name, or "My location" for null and blank names; always 4 decimals', () => {
    expect(locationLabel('Sofia', 42.67012, 23.37129)).toBe('Sofia (42.6701, 23.3713)');
    for (const name of [null, '', '  ']) expect(locationLabel(name, 48.1, 11.5)).toBe('My location (48.1000, 11.5000)');
  });
});
