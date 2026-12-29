import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  resolveRoute,
  coordKey,
  loadKey,
  missingResort,
  STEP_FOCUS,
  documentTitle,
  stepStatusText,
  shortPlaceLabel,
  resortsHeading,
  resortsLead,
  routeSelection,
  movesFocus,
  retryOnCommit,
  pageLinkSearch,
  isForecastStale,
  needsRefresh,
} from '../src/lib/flow.js';
import { parseRoute, formatRoute, PAGES } from '../src/lib/route.js';
import { SKIER_LEVELS } from '../src/lib/decision.js';

const TODAY = '2026-12-16';
const munich = { label: 'Munich', lat: 48.1351, lon: 11.582 };
const search = (over = {}) => ({ location: munich, date: TODAY, level: 'intermediate', radius: null, ...over });
const route = (step, over = {}, resortId = step === 'resort' ? 'a' : null) => ({
  step,
  resortId,
  search: search(over),
});
const resolve = (r, loadedKey = null) => resolveRoute(r, { today: TODAY, loadedKey });

describe('resolveRoute', () => {
  it.each(['resorts', 'resort'])(
    'sends %s without a location to search with a replace redirect and no notice',
    (step) => {
      const res = resolve(route(step, { location: null, level: 'expert' }));
      expect(res.step).toBe('search');
      expect(res.resortId).toBeNull();
      expect(res.redirect).toBe(
        formatRoute({ step: 'search', resortId: null, search: { location: null, date: TODAY, level: 'expert' } }),
      );
      expect(res.notices).toEqual([]);
      expect(res.load).toBe(false);
    },
  );

  it('fills a missing date with today and redirects silently', () => {
    const res = resolve(route('resorts', { date: null }));
    expect(res.date).toBe(TODAY);
    expect(res.redirect).toBe(formatRoute(route('resorts')));
    expect(res.notices).toEqual([]);
  });

  it.each(['2026-12-15', '2026-12-23'])('resets the out-of-window date %s to today with a notice', (date) => {
    const res = resolve(route('resort', { date }));
    expect(res.date).toBe(TODAY);
    expect(res.step).toBe('resort');
    expect(res.redirect).toBe(formatRoute(route('resort')));
    expect(res.notices).toEqual([
      {
        key: 'route-date-reset',
        kind: 'info',
        message: 'That date is outside the 7-day forecast – showing today instead.',
        scope: 'app',
      },
    ]);
  });

  it('keeps the last forecast day (today + 6)', () => {
    const res = resolve(route('resorts', { date: '2026-12-22' }));
    expect(res.date).toBe('2026-12-22');
    expect(res.redirect).toBeNull();
    expect(res.notices).toEqual([]);
  });

  it('replaces an unknown level with intermediate and redirects', () => {
    const res = resolve(route('resorts', { level: 'yeti' }));
    expect(res.level).toBe('intermediate');
    expect(res.redirect).toBe(formatRoute(route('resorts')));
    expect(res.notices).toEqual([]);
  });

  it('replaces a missing level with intermediate and redirects', () => {
    const res = resolve(route('resorts', { level: null }));
    expect(res.level).toBe('intermediate');
    expect(res.redirect).toBe(formatRoute(route('resorts')));
  });

  it.each(SKIER_LEVELS)('keeps the level %s', (level) => {
    const res = resolve(route('resorts', { level }));
    expect(res.level).toBe(level);
    expect(res.redirect).toBeNull();
  });

  it('loads a new location and not one already loaded', () => {
    expect(resolve(route('resorts')).load).toBe(true);
    expect(resolve(route('resorts'), loadKey(munich, null)).load).toBe(false);
    expect(resolve(route('resorts'), '0.0000,0.0000|auto').load).toBe(true);
  });

  it('keeps the resort id and search on a valid resort route', () => {
    const res = resolve(route('resort', {}, 'osm:way/1'));
    expect(res).toEqual({
      step: 'resort',
      resortId: 'osm:way/1',
      location: munich,
      date: TODAY,
      level: 'intermediate',
      radius: null,
      load: true,
      redirect: null,
      notices: [],
      from: null,
    });
  });

  it('makes one batched request for a whole walk with the same search', () => {
    const hashes = [
      '#/',
      formatRoute(route('resorts')),
      formatRoute(route('resort', {}, 'a')),
      formatRoute(route('resorts')),
      formatRoute(route('resort', {}, 'b')),
    ];
    let loadedKey = null;
    let loads = 0;
    for (const hash of hashes) {
      const res = resolveRoute(parseRoute(hash), { today: TODAY, loadedKey });
      expect(res.redirect).toBeNull();
      if (res.load) {
        loads += 1;
        loadedKey = loadKey(res.location, res.radius);
      }
    }
    expect(loads).toBe(1);
  });

  describe('search step', () => {
    it('resolves an empty search with no redirect (no loop)', () => {
      const res = resolveRoute(parseRoute('#/'), { today: TODAY, loadedKey: null });
      expect(res).toMatchObject({
        step: 'search',
        location: null,
        date: TODAY,
        level: 'intermediate',
        load: false,
        redirect: null,
        notices: [],
      });
    });

    it('normalises date and level without a redirect or notice', () => {
      const res = resolve(route('search', { location: null, date: '2020-01-01', level: 'yeti' }, null));
      expect(res).toMatchObject({ step: 'search', date: TODAY, level: 'intermediate', redirect: null, notices: [] });
    });

    it('settles a rule-1 redirect target in one step', () => {
      const first = resolve(route('resorts', { location: null, date: '2020-01-01', level: 'yeti' }));
      const second = resolveRoute(parseRoute(first.redirect), { today: TODAY, loadedKey: null });
      expect(second.redirect).toBeNull();
    });

    it('keeps a location on the search step and loads it', () => {
      const res = resolve(route('search', {}, null));
      expect(res).toMatchObject({ step: 'search', location: munich, redirect: null, load: true });
    });
  });

  describe('pages', () => {
    const FROM = { step: 'resort', resortId: 'a' };
    const page = (step, over = {}) => ({ ...route(step, over, null), from: FROM });

    it.each(PAGES)('keeps %s without a location: no redirect, no notice, no load', (step) => {
      const res = resolveRoute(parseRoute(`#/${step}`), { today: TODAY, loadedKey: null });
      expect(res).toMatchObject({ step, resortId: null, location: null, redirect: null, notices: [], load: false });
      expect(res.from).toEqual({ step: 'search', resortId: null });
    });

    it.each(PAGES)(
      'never loads, redirects or posts a notice on %s, even with a new location and a bad date',
      (step) => {
        const res = resolve(page(step, { date: '2020-01-01', level: 'yeti' }), null);
        expect(res).toMatchObject({
          step,
          location: munich,
          date: TODAY,
          level: 'intermediate',
          load: false,
          redirect: null,
          notices: [],
        });
        expect(res.from).toEqual(FROM);
      },
    );

    it('gives from null on flow routes', () => {
      expect(resolve(route('resorts')).from).toBeNull();
    });
  });
});

describe('routeSelection', () => {
  it('takes the id of a resort route', () => {
    expect(routeSelection({ step: 'resort', resortId: 'b', load: false }, 'a')).toBe('b');
    expect(routeSelection({ step: 'resort', resortId: 'b', load: true }, 'a')).toBe('b');
  });

  it('clears the selection off the resort step, even while the search stays loaded', () => {
    expect(routeSelection({ step: 'resorts', resortId: null, load: false }, 'a')).toBeNull();
    expect(routeSelection({ step: 'search', resortId: null, load: false }, 'a')).toBeNull();
  });

  it('drops the last viewed resort when a new location loads (it belongs to the old list)', () => {
    expect(routeSelection({ step: 'resorts', resortId: null, load: true }, 'a')).toBeNull();
    expect(routeSelection({ step: 'search', resortId: null, load: true }, 'a')).toBeNull();
  });
});

describe('coordKey', () => {
  it('matches the old main.js format', () => {
    expect(coordKey({ lat: 48.13512, lon: 11.5 })).toBe('48.1351,11.5000');
    expect(coordKey({ lat: -0.00001, lon: -120.123456 })).toBe('-0.0000,-120.1235');
  });
});

const row = (id, name, status) => ({ resort: { id, name }, decision: { status } });
const state = (over = {}) => ({
  step: 'resort',
  location: munich,
  date: TODAY,
  level: 'expert',
  rows: [row('a', 'Alpha', 'GO'), row('b', 'Beta', 'NO-GO')],
  loading: { resorts: false, weather: false },
  resortSource: 'openskimap',
  selectedResortId: 'a',
  ...over,
});

describe('missingResort', () => {
  it('is null while resorts or weather load', () => {
    expect(missingResort(state({ selectedResortId: 'zz', loading: { resorts: true, weather: false } }))).toBeNull();
    expect(missingResort(state({ selectedResortId: 'zz', loading: { resorts: false, weather: true } }))).toBeNull();
  });

  it('is null after a failed load', () => {
    expect(missingResort(state({ selectedResortId: 'zz', rows: [], resortSource: null }))).toBeNull();
  });

  it('is null when the resort is in the list', () => {
    expect(missingResort(state())).toBeNull();
  });

  it('is null off the resort step or without a location', () => {
    expect(missingResort(state({ step: 'resorts', selectedResortId: 'zz' }))).toBeNull();
    expect(missingResort(state({ location: null, selectedResortId: 'zz' }))).toBeNull();
  });

  it('redirects to the resorts route of the same search when the resort is absent', () => {
    expect(missingResort(state({ selectedResortId: 'zz' }))).toEqual({
      redirect: formatRoute({
        step: 'resorts',
        resortId: null,
        search: { location: munich, date: TODAY, level: 'expert' },
      }),
      notice: {
        key: 'route-resort-missing',
        kind: 'warning',
        message: 'That resort is not in the list near Munich. Pick one below.',
        scope: 'app',
      },
    });
  });

  it('redirects when a load found no resorts at all', () => {
    expect(missingResort(state({ rows: [], selectedResortId: 'a' }))?.notice.key).toBe('route-resort-missing');
  });
});

describe('STEP_FOCUS', () => {
  it('is frozen and names the step headings', () => {
    expect(Object.isFrozen(STEP_FOCUS)).toBe(true);
    expect(STEP_FOCUS).toEqual({
      search: 'hero-title',
      resorts: 'resorts-title',
      resort: 'decision-title',
      legal: 'legal-title',
      privacy: 'privacy-title',
      changelog: 'changelog-title',
    });
  });

  it('names ids that exist in index.html', () => {
    const html = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'index.html'), 'utf8');
    // decision-title is rendered by the decision card, not the static shell.
    const staticIds = Object.values(STEP_FOCUS).filter((id) => id !== STEP_FOCUS.resort);
    expect(staticIds).toHaveLength(5);
    for (const id of staticIds) expect(html).toContain(`id="${id}"`);
  });
});

describe('documentTitle', () => {
  it('titles each step', () => {
    expect(documentTitle(state({ step: 'search' }))).toBe('Snow Seer – Is it a ski day?');
    expect(documentTitle(state({ step: 'resorts' }))).toBe('Resorts near Munich – Snow Seer');
    expect(documentTitle(state())).toBe('Alpha – Snow Seer');
  });

  it('titles the resort step with the English name, not the original name', () => {
    const rows = [{ resort: { id: 'u', name: 'Uyazy-Tau', originalName: 'Уязы-Тау' }, decision: { status: 'GO' } }];
    expect(documentTitle(state({ rows, selectedResortId: 'u' }))).toBe('Uyazy-Tau – Snow Seer');
  });

  it('titles the pages', () => {
    expect(documentTitle(state({ step: 'legal' }))).toBe('Legal notice – Snow Seer');
    expect(documentTitle(state({ step: 'privacy' }))).toBe('Privacy – Snow Seer');
    expect(documentTitle(state({ step: 'changelog' }))).toBe("What's new – Snow Seer");
  });

  it('shows a loading title while the resort rows load', () => {
    expect(documentTitle(state({ rows: [], loading: { resorts: true, weather: false } }))).toBe(
      'Loading resort… – Snow Seer',
    );
    expect(documentTitle(state({ loading: { resorts: false, weather: true } }))).toBe('Loading resort… – Snow Seer');
  });
});

describe('stepStatusText', () => {
  const twelve = () => [
    ...Array.from({ length: 4 }, (_, i) => row(`g${i}`, `G${i}`, 'GO')),
    ...Array.from({ length: 5 }, (_, i) => row(`c${i}`, `C${i}`, 'CAUTION')),
    ...Array.from({ length: 3 }, (_, i) => row(`n${i}`, `N${i}`, 'NO-GO')),
  ];

  it('is empty on the search step', () => {
    expect(stepStatusText(state({ step: 'search' }))).toBe('');
  });

  it.each(PAGES)('is empty on the %s page, even with a location and while loading', (step) => {
    expect(stepStatusText(state({ step }))).toBe('');
    expect(stepStatusText(state({ step, loading: { resorts: true, weather: false } }))).toBe('');
  });

  it('announces loading', () => {
    expect(stepStatusText(state({ step: 'resorts', loading: { resorts: true, weather: false } }))).toBe(
      'Loading resorts near Munich…',
    );
    expect(stepStatusText(state({ loading: { resorts: false, weather: true } }))).toBe('Loading resorts near Munich…');
  });

  it('counts the loaded resorts by status', () => {
    expect(stepStatusText(state({ step: 'resorts', rows: twelve() }))).toBe(
      '12 resorts near Munich: 4 GO, 5 MAYBE, 3 NO-GO.',
    );
  });

  it('adds the resorts without data only when there are any', () => {
    const rows = [...twelve(), row('u1', 'U1', 'UNKNOWN'), row('u2', 'U2', 'UNKNOWN')];
    expect(stepStatusText(state({ step: 'resorts', rows }))).toBe(
      '14 resorts near Munich: 4 GO, 5 MAYBE, 3 NO-GO, 2 without data.',
    );
  });

  it('uses the singular for one resort', () => {
    const rows = [row('g0', 'G0', 'GO')];
    expect(stepStatusText(state({ step: 'resorts', rows }))).toBe('1 resort near Munich: 1 GO, 0 MAYBE, 0 NO-GO.');
  });

  it('keeps the plural for zero resorts', () => {
    expect(stepStatusText(state({ step: 'resorts', rows: [] }))).toBe('0 resorts near Munich: 0 GO, 0 MAYBE, 0 NO-GO.');
  });

  it('announces the selected resort', () => {
    expect(stepStatusText(state())).toBe('Alpha: GO.');
    expect(stepStatusText(state({ selectedResortId: 'b' }))).toBe('Beta: NO-GO.');
  });

  it('is empty when there is nothing to announce', () => {
    expect(stepStatusText(state({ selectedResortId: 'zz' }))).toBe('');
    expect(stepStatusText(state({ step: 'resorts', location: null }))).toBe('');
  });
});

describe('shortPlaceLabel', () => {
  it.each([
    ['Munich, Bavaria, Germany', 'Munich'],
    ['  Munich , Bavaria', 'Munich'],
    ['Zermatt', 'Zermatt'],
    ['My location (47.1234, 11.1234)', 'My location (47.1234, 11.1234)'],
    ['Sofia (42.6701, 23.3713)', 'Sofia (42.6701, 23.3713)'],
    ['Sofia (42.6701, 23.3713), Bulgaria', 'Sofia (42.6701, 23.3713)'],
    [', x', ', x'],
    ['  ', ''],
  ])('cuts %j at the first comma outside brackets: %j', (label, expected) => {
    expect(shortPlaceLabel(label)).toBe(expected);
  });

  it('is an empty string for a value that is not a string', () => {
    expect(shortPlaceLabel(undefined)).toBe('');
    expect(shortPlaceLabel(null)).toBe('');
    expect(shortPlaceLabel(42)).toBe('');
  });

  it('keeps a stray closing bracket from hiding the cut', () => {
    expect(shortPlaceLabel('A), B')).toBe('A)');
  });
});

describe('resortsHeading', () => {
  const rows = (n) => Array.from({ length: n }, (_, i) => row(`r${i}`, `R${i}`, 'GO'));

  it('is "Resorts" without a location', () => {
    expect(resortsHeading(state({ step: 'resorts', location: null }))).toBe('Resorts');
  });

  it('counts the resorts and uses the short place', () => {
    const loc = { ...munich, label: 'Munich, Bavaria, Germany' };
    expect(resortsHeading(state({ location: loc, rows: rows(5) }))).toBe('5 resorts near Munich');
    expect(resortsHeading(state({ location: loc, rows: rows(1) }))).toBe('1 resort near Munich');
  });

  it('keeps a coordinate label whole', () => {
    const loc = { ...munich, label: 'My location (47.1234, 11.1234)' };
    expect(resortsHeading(state({ location: loc, rows: rows(2) }))).toBe(
      '2 resorts near My location (47.1234, 11.1234)',
    );
  });

  it('has no count while the resorts load or when there are none', () => {
    expect(resortsHeading(state({ rows: [], loading: { resorts: true, weather: false } }))).toBe('Resorts near Munich');
    expect(resortsHeading(state({ rows: [] }))).toBe('Resorts near Munich');
  });
});

describe('resortsLead', () => {
  it('names the skier level', () => {
    expect(resortsLead(state({ level: 'intermediate' }))).toBe(
      'Ranked by Match Score for Intermediate skiers. Tick two to compare.',
    );
    expect(resortsLead(state({ level: 'beginner' }))).toBe(
      'Ranked by Match Score for Beginner skiers. Tick two to compare.',
    );
  });

  it('drops the ranking sentence for an unknown level', () => {
    expect(resortsLead(state({ level: 'nope' }))).toBe('Tick two to compare.');
    expect(resortsLead(state({ level: undefined }))).toBe('Tick two to compare.');
  });
});

describe('movesFocus', () => {
  const shown = (step, resortId = null) => ({ step, resortId });

  it('moves focus on a step change or to another resort', () => {
    expect(movesFocus(null, shown('search'))).toBe(true);
    expect(movesFocus(shown('search'), shown('resorts'))).toBe(true);
    expect(movesFocus(shown('resort', 'a'), shown('resorts'))).toBe(true);
    expect(movesFocus(shown('resort', 'a'), shown('resort', 'b'))).toBe(true);
    expect(movesFocus(shown('resort', 'a'), shown('legal'))).toBe(true);
    expect(movesFocus(shown('legal'), shown('privacy'))).toBe(true);
  });

  it('keeps focus and scroll on a same-step route change (a day click in the outlook, a date reset)', () => {
    expect(movesFocus(shown('resort', 'a'), shown('resort', 'a'))).toBe(false);
    expect(movesFocus(shown('resorts'), shown('resorts'))).toBe(false);
  });
});

describe('retryOnCommit', () => {
  const key = loadKey(munich, null);

  it('retries a search commit for the location whose last load failed', () => {
    expect(retryOnCommit(munich, { loadedKey: key, lastLoadFailed: true })).toBe(true);
    // The route alone does not reload it: the failed location still counts as loaded.
    expect(resolve(route('resorts'), key).load).toBe(false);
  });

  it('leaves a loaded location and a new location to the route', () => {
    expect(retryOnCommit(munich, { loadedKey: key, lastLoadFailed: false })).toBe(false);
    expect(retryOnCommit(munich, { loadedKey: '0.0000,0.0000|auto', lastLoadFailed: true })).toBe(false);
    expect(retryOnCommit(munich, { loadedKey: null, lastLoadFailed: false })).toBe(false);
  });
});

/** Runs `fn` with the process time zone pinned (the day rule is local). */
function inZone(zone, fn) {
  const before = process.env.TZ;
  process.env.TZ = zone;
  try {
    fn();
  } finally {
    if (before === undefined) delete process.env.TZ;
    else process.env.TZ = before;
  }
}

const MINUTE = 60_000;

describe('isForecastStale', () => {
  const noon = Date.UTC(2026, 11, 16, 11, 0);

  it('null loadedAt is never stale', () => {
    expect(isForecastStale(null, noon)).toBe(false);
  });

  it('59 minutes on the same day is fresh', () => {
    inZone('Europe/Berlin', () => expect(isForecastStale(noon, noon + 59 * MINUTE)).toBe(false));
  });

  it('exactly one hour is stale', () => {
    inZone('Europe/Berlin', () => expect(isForecastStale(noon, noon + 60 * MINUTE)).toBe(true));
  });

  it('a local day change is stale even after 15 minutes', () => {
    inZone('Europe/Berlin', () =>
      expect(isForecastStale(Date.UTC(2026, 11, 16, 22, 50), Date.UTC(2026, 11, 16, 23, 5))).toBe(true),
    );
  });

  it('a clock set back on the same day is not stale', () => {
    inZone('Europe/Berlin', () => expect(isForecastStale(noon, noon - 5 * 60 * MINUTE)).toBe(false));
  });

  it('spring forward: 50 real minutes across 2026-03-29 02:00 is fresh', () => {
    inZone('Europe/Berlin', () =>
      expect(isForecastStale(Date.UTC(2026, 2, 29, 0, 30), Date.UTC(2026, 2, 29, 1, 20))).toBe(false),
    );
  });

  it('fall back: 50 real minutes across 2026-10-25 03:00 is fresh although the wall clock went back', () => {
    inZone('Europe/Berlin', () =>
      expect(isForecastStale(Date.UTC(2026, 9, 25, 0, 30), Date.UTC(2026, 9, 25, 1, 20))).toBe(false),
    );
  });

  it('honours a custom maxAgeMs', () => {
    inZone('Europe/Berlin', () => expect(isForecastStale(noon, noon + 2 * MINUTE, MINUTE)).toBe(true));
  });
});

describe('needsRefresh', () => {
  const loadedAt = new Date(2026, 11, 16, 10, 0).getTime();
  const freshness = (over = {}) => ({
    loadedKey: loadKey(munich, null),
    pendingKey: null,
    loadedAt,
    now: loadedAt + 61 * MINUTE,
    ...over,
  });

  it('false without a location', () => {
    expect(needsRefresh(null, freshness())).toBe(false);
  });

  it('false for a place other than the loaded one (e.g. a startup pre-fill)', () => {
    expect(needsRefresh({ label: 'Elsewhere', lat: 1, lon: 2 }, freshness())).toBe(false);
  });

  it('false while a load is pending', () => {
    expect(needsRefresh(munich, freshness({ pendingKey: loadKey(munich, null) }))).toBe(false);
  });

  it('false when fresh', () => {
    expect(needsRefresh(munich, freshness({ now: loadedAt + MINUTE }))).toBe(false);
  });

  it('true for the loaded place once stale', () => {
    expect(needsRefresh(munich, freshness())).toBe(true);
  });

  it('true for the loaded place after the day changed', () => {
    const late = new Date(2026, 11, 16, 23, 50).getTime();
    expect(needsRefresh(munich, freshness({ loadedAt: late, now: late + 15 * MINUTE }))).toBe(true);
  });
});

describe('pageLinkSearch', () => {
  const key = loadKey(munich, null);

  it('drops a location that is not loaded when the origin is Search (a startup pre-fill)', () => {
    const out = pageLinkSearch(search(), { originStep: 'search', loadedKey: null });
    expect(out).toEqual(search({ location: null }));
    expect(pageLinkSearch(search(), { originStep: 'search', loadedKey: '0.0000,0.0000|auto' }).location).toBeNull();
  });

  it('keeps the loaded location on Search, and any location on Resorts and Resort', () => {
    expect(pageLinkSearch(search(), { originStep: 'search', loadedKey: key })).toEqual(search());
    // A load in flight for this location (rendered before loadedKey is set) counts as committed.
    expect(pageLinkSearch(search(), { originStep: 'search', loadedKey: null, pendingKey: key })).toEqual(search());
    expect(pageLinkSearch(search(), { originStep: 'resorts', loadedKey: null })).toEqual(search());
    expect(pageLinkSearch(search(), { originStep: 'resort', loadedKey: null })).toEqual(search());
  });

  it('keeps date and level and copies the search', () => {
    const input = search({ level: 'expert' });
    const out = pageLinkSearch(input, { originStep: 'search', loadedKey: null });
    expect(out).toEqual({ location: null, date: TODAY, level: 'expert', radius: null });
    expect(input.location).toBe(munich);
    expect(pageLinkSearch(search({ location: null }), { originStep: 'search', loadedKey: null }).location).toBeNull();
  });

  it('Back from a page opened on Search with a pre-fill does not load', () => {
    const linked = pageLinkSearch(search(), { originStep: 'search', loadedKey: null });
    const back = parseRoute(formatRoute({ step: 'search', resortId: null, search: linked }));
    expect(resolve(back, null).load).toBe(false);
  });
});
