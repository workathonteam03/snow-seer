import { describe, it, expect } from 'vitest';
import { createLatestGuard, createCommitTracker } from '../src/lib/latest.js';

describe('createLatestGuard', () => {
  it('a fresh ticket is current and not aborted', () => {
    const guard = createLatestGuard();
    const t = guard.next();
    expect(t.isCurrent()).toBe(true);
    expect(t.signal.aborted).toBe(false);
  });

  it('next() aborts the previous ticket and makes it stale; the newest stays current', () => {
    const guard = createLatestGuard();
    const first = guard.next();
    const second = guard.next();
    expect(first.signal.aborted).toBe(true);
    expect(first.isCurrent()).toBe(false);
    expect(second.isCurrent()).toBe(true);
    expect(second.signal.aborted).toBe(false);
    const third = guard.next();
    expect(second.isCurrent()).toBe(false);
    expect(second.signal.aborted).toBe(true);
    expect(third.isCurrent()).toBe(true);
  });

  it('separate guards do not interfere', () => {
    const a = createLatestGuard();
    const b = createLatestGuard();
    const ta = a.next();
    b.next();
    expect(ta.isCurrent()).toBe(true);
  });
});

describe('createCommitTracker', () => {
  it('a mark stays unchanged while nobody commits', () => {
    const tracker = createCommitTracker();
    const unchanged = tracker.mark();
    expect(unchanged()).toBe(true);
  });

  it('a commit after the mark makes it stale (a late geolocation must not override a user choice)', () => {
    const tracker = createCommitTracker();
    const startup = tracker.mark();
    tracker.commit();
    expect(startup()).toBe(false);
  });

  it('a commit before the mark does not affect it', () => {
    const tracker = createCommitTracker();
    tracker.commit();
    const later = tracker.mark();
    expect(later()).toBe(true);
    tracker.commit();
    expect(later()).toBe(false);
  });
});
