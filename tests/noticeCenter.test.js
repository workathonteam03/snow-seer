import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createStore } from '../src/state.js';
import { createNoticeCenter } from '../src/lib/noticeCenter.js';

let store;
let center;
const notices = () => store.getState().notices;
const has = (id) => notices().some((n) => n.id === id);

beforeEach(() => {
  vi.useFakeTimers();
  store = createStore({ notices: [] });
  center = createNoticeCenter({
    getNotices: () => store.getState().notices,
    setNotices: (n) => store.setState({ notices: n }),
  });
});
afterEach(() => {
  center.dispose();
  vi.useRealTimers();
});

describe('createNoticeCenter timing', () => {
  it('an info notice closes at 4000 ms, not at 3999', () => {
    const id = center.add({ kind: 'info', message: 'hi' });
    vi.advanceTimersByTime(3999);
    expect(has(id)).toBe(true);
    vi.advanceTimersByTime(1);
    expect(has(id)).toBe(false);
  });

  it('a success notice closes at 4000 ms', () => {
    const id = center.add({ kind: 'success', message: 'ok' });
    vi.advanceTimersByTime(4000);
    expect(has(id)).toBe(false);
  });

  it('a user warning closes at 7000 ms', () => {
    const id = center.add({ kind: 'warning', origin: 'user', message: 'w' });
    vi.advanceTimersByTime(6999);
    expect(has(id)).toBe(true);
    vi.advanceTimersByTime(1);
    expect(has(id)).toBe(false);
  });

  it('errors and system warnings persist', () => {
    const e = center.add({ kind: 'error', message: 'e' });
    const w = center.add({ kind: 'warning', message: 'w' });
    vi.advanceTimersByTime(60000);
    expect(has(e)).toBe(true);
    expect(has(w)).toBe(true);
  });

  it('a re-add at 3000 ms restarts the timer and keeps the id', () => {
    const id = center.add({ kind: 'info', message: 'x' });
    vi.advanceTimersByTime(3000);
    expect(center.add({ kind: 'info', message: 'x' })).toBe(id);
    expect(notices()).toHaveLength(1);
    vi.advanceTimersByTime(3999);
    expect(has(id)).toBe(true);
    vi.advanceTimersByTime(1);
    expect(has(id)).toBe(false);
  });

  it('re-adding as an error turns the notice persistent', () => {
    const id = center.add({ key: 'k', kind: 'info', message: 'x' });
    center.add({ key: 'k', kind: 'error', message: 'y' });
    vi.advanceTimersByTime(60000);
    expect(has(id)).toBe(true);
  });
});

describe('createNoticeCenter pause', () => {
  it('pause on hover at 2000 ms, wait 10 s, resume: it closes 2000 ms later', () => {
    const id = center.add({ kind: 'info', message: 'x' });
    vi.advanceTimersByTime(2000);
    center.pause(id, 'hover');
    vi.advanceTimersByTime(10000);
    expect(has(id)).toBe(true);
    center.resume(id, 'hover');
    vi.advanceTimersByTime(1999);
    expect(has(id)).toBe(true);
    vi.advanceTimersByTime(1);
    expect(has(id)).toBe(false);
  });

  it('hover and focus: resuming hover alone keeps it paused; resuming focus too resumes it', () => {
    const id = center.add({ kind: 'warning', origin: 'user', message: 'x' });
    center.pause(id, 'hover');
    center.pause(id, 'focus');
    center.resume(id, 'hover');
    vi.advanceTimersByTime(20000);
    expect(has(id)).toBe(true);
    center.resume(id, 'focus');
    vi.advanceTimersByTime(7000);
    expect(has(id)).toBe(false);
  });

  it('a re-add while hovered restarts from the full timeout but stays paused', () => {
    const id = center.add({ kind: 'info', message: 'x' });
    vi.advanceTimersByTime(3000);
    center.pause(id, 'hover');
    center.add({ kind: 'info', message: 'x' });
    vi.advanceTimersByTime(10000);
    expect(has(id)).toBe(true);
    center.resume(id, 'hover');
    vi.advanceTimersByTime(3999);
    expect(has(id)).toBe(true);
    vi.advanceTimersByTime(1);
    expect(has(id)).toBe(false);
  });

  it('pause or resume on a persistent or unknown id is a no-op', () => {
    const id = center.add({ kind: 'error', message: 'e' });
    const set = vi.fn();
    expect(() => {
      center.pause(id, 'hover');
      center.resume(id, 'hover');
      center.pause('nope', 'hover');
      center.resume('nope', 'focus');
    }).not.toThrow();
    store.subscribe(set);
    expect(set).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('createNoticeCenter cleanup', () => {
  it('dismiss clears the timer; a double dismiss is a no-op', () => {
    const clearTimeout = vi.fn((h) => globalThis.clearTimeout(h));
    center = createNoticeCenter({
      getNotices: () => store.getState().notices,
      setNotices: (n) => store.setState({ notices: n }),
      timers: { setTimeout: (fn, ms) => globalThis.setTimeout(fn, ms), clearTimeout, now: () => Date.now() },
    });
    const id = center.add({ kind: 'info', message: 'x' });
    center.dismiss(id);
    expect(clearTimeout).toHaveBeenCalledTimes(1);
    expect(has(id)).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
    const listener = vi.fn();
    store.subscribe(listener);
    center.dismiss(id);
    expect(listener).not.toHaveBeenCalled();
  });

  it('dismiss after expiry is a no-op', () => {
    const id = center.add({ kind: 'info', message: 'x' });
    vi.advanceTimersByTime(4000);
    const listener = vi.fn();
    store.subscribe(listener);
    center.dismiss(id);
    expect(listener).not.toHaveBeenCalled();
  });

  it("an evicted notice's timer is cleared and never removes another notice", () => {
    const first = center.add({ kind: 'info', message: 'a' });
    center.add({ kind: 'info', message: 'b' });
    center.add({ kind: 'info', message: 'c' });
    center.add({ kind: 'info', message: 'd' });
    expect(has(first)).toBe(false);
    expect(vi.getTimerCount()).toBe(3);
  });

  it('clearScope removes that scope and clears its timers', () => {
    center.add({ kind: 'info', message: 'load', scope: 'load' });
    const keep = center.add({ kind: 'info', message: 'app' });
    center.clearScope('load');
    expect(notices().map((n) => n.id)).toEqual([keep]);
    expect(vi.getTimerCount()).toBe(1);
  });

  it('dispose clears every timer', () => {
    center.add({ kind: 'info', message: 'a' });
    center.add({ kind: 'warning', origin: 'user', message: 'b' });
    center.dispose();
    expect(vi.getTimerCount()).toBe(0);
  });
});
