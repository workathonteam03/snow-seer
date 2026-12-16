// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createHashNavigator } from '../src/lib/hashNav.js';
import { parseRoute } from '../src/lib/route.js';

const nextHashChange = () =>
  new Promise((resolve) => window.addEventListener('hashchange', resolve, { once: true }));

async function resetHash() {
  if (window.location.hash === '') return;
  const changed = nextHashChange();
  window.location.hash = '';
  await changed;
}

describe('createHashNavigator', () => {
  // The interface has no stop(): listeners from earlier tests stay attached but only call
  // their own (stale) mocks, so each test asserts on its own onRoute only.
  const make = (onRoute) => createHashNavigator({ win: window, onRoute });

  beforeEach(async () => {
    await resetHash();
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await resetHash();
  });

  it('start() reports the current route once as initial', async () => {
    const changed = nextHashChange();
    window.location.hash = '#/resorts?date=2026-12-20';
    await changed;
    const onRoute = vi.fn();
    make(onRoute).start();
    expect(onRoute).toHaveBeenCalledTimes(1);
    expect(onRoute).toHaveBeenCalledWith(parseRoute('#/resorts?date=2026-12-20'), { initial: true });
  });

  it('go(hash) pushes a history entry and reports the route on hashchange', async () => {
    const onRoute = vi.fn();
    const nav = make(onRoute);
    nav.start();
    onRoute.mockClear();
    const before = window.history.length;

    const changed = nextHashChange();
    nav.go('#/resort/abc?level=beginner');
    await changed;

    expect(window.location.hash).toBe('#/resort/abc?level=beginner');
    expect(window.history.length).toBe(before + 1);
    expect(onRoute).toHaveBeenCalledTimes(1);
    expect(onRoute).toHaveBeenCalledWith(parseRoute('#/resort/abc?level=beginner'), {
      initial: false,
    });
    expect(nav.current()).toEqual(parseRoute('#/resort/abc?level=beginner'));
  });

  it('go(hash, { replace: true }) replaces the entry and reports the route itself', () => {
    const onRoute = vi.fn();
    const nav = make(onRoute);
    nav.start();
    onRoute.mockClear();
    const before = window.history.length;
    const replaceState = vi.spyOn(window.history, 'replaceState');

    nav.go('#/resorts?date=2026-12-24', { replace: true });

    expect(replaceState).toHaveBeenCalledWith(null, '', '#/resorts?date=2026-12-24');
    expect(window.history.length).toBe(before);
    expect(window.location.hash).toBe('#/resorts?date=2026-12-24');
    expect(onRoute).toHaveBeenCalledTimes(1);
    expect(onRoute).toHaveBeenCalledWith(parseRoute('#/resorts?date=2026-12-24'), {
      initial: false,
    });
  });

  it('go to the current hash does nothing', async () => {
    const changed = nextHashChange();
    window.location.hash = '#/resorts';
    await changed;
    const onRoute = vi.fn();
    const nav = make(onRoute);
    nav.start();
    onRoute.mockClear();
    const replaceState = vi.spyOn(window.history, 'replaceState');

    nav.go('#/resorts');
    nav.go('#/resorts', { replace: true });
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(onRoute).not.toHaveBeenCalled();
    expect(replaceState).not.toHaveBeenCalled();
  });

  it('treats an empty hash as the search route #/', async () => {
    const onRoute = vi.fn();
    const nav = make(onRoute);
    nav.start();
    onRoute.mockClear();

    nav.go('#/');
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(onRoute).not.toHaveBeenCalled();
    expect(nav.current()).toEqual(parseRoute('#/'));
  });
});
