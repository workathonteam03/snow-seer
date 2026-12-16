import { noticeTimeout, upsertNotice, removeNotice, removeScope } from './notices.js';

/**
 * Notice timers and the store bridge. Timers live in a map keyed by notice id, so a removal or a
 * re-add always clears exactly that notice's timer and a stale timer never removes another notice.
 * `timers` defaults are resolved at call time, so fake timers installed later still apply.
 */
export function createNoticeCenter({ getNotices, setNotices, timers = {} }) {
  const setT = (fn, ms) => (timers.setTimeout ?? globalThis.setTimeout)(fn, ms);
  const clearT = (handle) => (timers.clearTimeout ?? globalThis.clearTimeout)(handle);
  const now = () => (timers.now ?? Date.now)();

  let idCounter = 0;
  let seqCounter = 0;
  const nextId = () => `n${++idCounter}`;
  const nextSeq = () => ++seqCounter;

  /** id -> { handle, deadline, remaining, reasons:Set } for notices that close by themselves. */
  const entries = new Map();

  function stop(entry) {
    if (entry.handle !== null) clearT(entry.handle);
    entry.handle = null;
  }

  function forget(id) {
    const entry = entries.get(id);
    if (!entry) return;
    stop(entry);
    entries.delete(id);
  }

  function schedule(id, entry) {
    entry.deadline = now() + entry.remaining;
    const handle = setT(() => {
      if (entries.get(id) !== entry || entry.handle !== handle) return;
      entries.delete(id);
      const list = getNotices();
      const next = removeNotice(list, id);
      if (next !== list) setNotices(next);
    }, entry.remaining);
    entry.handle = handle;
  }

  return {
    add(input) {
      const res = upsertNotice(getNotices(), input, { nextId, nextSeq });
      for (const id of res.evicted) forget(id);
      const notice = res.list.find((n) => n.id === res.id);
      const timeout = noticeTimeout(notice);
      if (timeout === null) {
        forget(res.id);
      } else {
        const entry = entries.get(res.id) ?? { handle: null, deadline: null, remaining: timeout, reasons: new Set() };
        stop(entry);
        entry.remaining = timeout;
        entries.set(res.id, entry);
        // A re-add while hovered or focused restarts from the full timeout but stays paused.
        if (entry.reasons.size === 0) schedule(res.id, entry);
      }
      setNotices(res.list);
      return res.id;
    },

    dismiss(id) {
      forget(id);
      const list = getNotices();
      const next = removeNotice(list, id);
      if (next !== list) setNotices(next);
    },

    clearScope(scope) {
      const res = removeScope(getNotices(), scope);
      for (const id of res.removed) forget(id);
      if (res.removed.length) setNotices(res.list);
    },

    pause(id, reason) {
      const entry = entries.get(id);
      if (!entry) return;
      if (entry.reasons.size === 0 && entry.handle !== null) {
        entry.remaining = Math.max(0, entry.deadline - now());
        stop(entry);
      }
      entry.reasons.add(reason);
    },

    resume(id, reason) {
      const entry = entries.get(id);
      if (!entry || !entry.reasons.has(reason)) return;
      entry.reasons.delete(reason);
      if (entry.reasons.size === 0 && entry.handle === null) schedule(id, entry);
    },

    dispose() {
      for (const entry of entries.values()) stop(entry);
      entries.clear();
    },
  };
}
