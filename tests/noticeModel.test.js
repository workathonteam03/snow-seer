import { describe, it, expect } from 'vitest';
import {
  noticeTimeout,
  noticePlacement,
  noticeRole,
  upsertNotice,
  removeNotice,
  removeScope,
} from '../src/lib/notices.js';

function counters() {
  let id = 0;
  let seq = 0;
  return { nextId: () => `n${++id}`, nextSeq: () => ++seq };
}

describe('upsertNotice', () => {
  it('assigns id, seq, pulse 0 and the default key', () => {
    const c = counters();
    const input = { kind: 'info', message: 'Hello' };
    const res = upsertNotice([], input, c);
    expect(res.replaced).toBe(false);
    expect(res.evicted).toEqual([]);
    expect(res.list).toEqual([
      { id: 'n1', key: 'info:Hello', kind: 'info', message: 'Hello', scope: 'app', origin: 'system', seq: 1, pulse: 0 },
    ]);
    expect(res.id).toBe('n1');
  });

  it('the same key replaces in place and never mutates the input list', () => {
    const c = counters();
    let list = upsertNotice([], { key: 'geo', kind: 'warning', origin: 'user', message: 'a' }, c).list;
    list = upsertNotice(list, { kind: 'info', message: 'other' }, c).list;
    const before = list;
    const snapshot = JSON.stringify(list);
    const res = upsertNotice(list, { key: 'geo', kind: 'warning', origin: 'user', message: 'b' }, c);
    expect(JSON.stringify(before)).toBe(snapshot);
    expect(res.replaced).toBe(true);
    expect(res.id).toBe('n1');
    expect(res.list).toHaveLength(2);
    expect(res.list[0]).toMatchObject({ id: 'n1', key: 'geo', message: 'b', pulse: 1, seq: 3 });
    expect(res.list[1].id).toBe('n2');
  });

  it('two keyless notices with the same kind and message de-dupe', () => {
    const c = counters();
    let list = upsertNotice([], { kind: 'info', message: 'x' }, c).list;
    list = upsertNotice(list, { kind: 'info', message: 'x' }, c).list;
    expect(list).toHaveLength(1);
    expect(list[0].pulse).toBe(1);
  });

  it('an unknown kind is normalised to info', () => {
    const res = upsertNotice([], { kind: 'weird', message: 'x' }, counters());
    expect(res.list[0].kind).toBe('info');
    expect(res.list[0].key).toBe('info:x');
  });

  it('a 4th notice evicts the lowest seq', () => {
    const c = counters();
    let list = [];
    for (const m of ['a', 'b', 'c']) list = upsertNotice(list, { kind: 'info', message: m }, c).list;
    // re-adding "a" makes it newest, so "b" is now the oldest
    list = upsertNotice(list, { kind: 'info', message: 'a' }, c).list;
    const res = upsertNotice(list, { kind: 'info', message: 'd' }, c);
    expect(res.evicted).toEqual(['n2']);
    expect(res.list.map((n) => n.message)).toEqual(['a', 'c', 'd']);
  });

  it('eviction prefers non-error notices; with three errors the oldest error goes', () => {
    const c = counters();
    let list = upsertNotice([], { kind: 'error', message: 'e1' }, c).list;
    list = upsertNotice(list, { kind: 'info', message: 'i1' }, c).list;
    list = upsertNotice(list, { kind: 'error', message: 'e2' }, c).list;
    let res = upsertNotice(list, { kind: 'error', message: 'e3' }, c);
    expect(res.evicted).toEqual(['n2']);
    expect(res.list.map((n) => n.message)).toEqual(['e1', 'e2', 'e3']);
    res = upsertNotice(res.list, { kind: 'error', message: 'e4' }, c);
    expect(res.evicted).toEqual(['n1']);
    expect(res.list.map((n) => n.message)).toEqual(['e2', 'e3', 'e4']);
  });

  it('respects a custom max', () => {
    const c = counters();
    let list = upsertNotice([], { kind: 'info', message: 'a' }, { ...c, max: 1 }).list;
    const res = upsertNotice(list, { kind: 'info', message: 'b' }, { ...c, max: 1 });
    expect(res.list.map((n) => n.message)).toEqual(['b']);
  });
});

describe('removeNotice / removeScope', () => {
  it('removeNotice removes by id; an unknown id returns the same array', () => {
    const c = counters();
    const list = upsertNotice([], { kind: 'info', message: 'a' }, c).list;
    expect(removeNotice(list, 'nope')).toBe(list);
    expect(removeNotice(list, 'n1')).toEqual([]);
  });

  it('removeScope removes only that scope', () => {
    const c = counters();
    let list = upsertNotice([], { kind: 'info', message: 'a', scope: 'load' }, c).list;
    list = upsertNotice(list, { kind: 'info', message: 'b' }, c).list;
    const res = removeScope(list, 'load');
    expect(res.removed).toEqual(['n1']);
    expect(res.list.map((n) => n.message)).toEqual(['b']);
  });
});

describe('noticeTimeout / noticePlacement / noticeRole', () => {
  const cases = [
    [{ kind: 'info' }, 4000, 'toast', 'status'],
    [{ kind: 'success' }, 4000, 'toast', 'status'],
    [{ kind: 'warning', origin: 'user' }, 7000, 'toast', 'status'],
    [{ kind: 'warning', origin: 'system' }, null, 'inline', 'status'],
    [{ kind: 'warning' }, null, 'inline', 'status'],
    [{ kind: 'error', origin: 'user' }, null, 'inline', 'alert'],
    [{ kind: 'error' }, null, 'inline', 'alert'],
    [{ kind: 'bogus' }, 4000, 'toast', 'status'],
  ];
  for (const [n, timeout, placement, role] of cases) {
    it(`${JSON.stringify(n)} → ${timeout}, ${placement}, ${role}`, () => {
      expect(noticeTimeout(n)).toBe(timeout);
      expect(noticePlacement(n)).toBe(placement);
      expect(noticeRole(n)).toBe(role);
    });
  }
});
