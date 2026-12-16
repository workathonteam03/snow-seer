import { NOTICE_MAX, NOTICE_TIMEOUT_MS } from '../config.js';

// Pure notice model: no timers, no DOM. A notice is { id, key, kind, message, scope, origin, seq, pulse }.

const KINDS = new Set(['info', 'success', 'warning', 'error']);

const normaliseKind = (kind) => (KINDS.has(kind) ? kind : 'info');

/** Lifetime in ms, or null when the notice persists until it is dismissed or replaced. */
export function noticeTimeout(notice) {
  const kind = normaliseKind(notice.kind);
  if (kind === 'error') return null;
  if (kind === 'warning') return notice.origin === 'user' ? NOTICE_TIMEOUT_MS.warning : null;
  return NOTICE_TIMEOUT_MS[kind];
}

/** Notices that close by themselves go to the fixed toast region; persistent ones stay inline. */
export function noticePlacement(notice) {
  return noticeTimeout(notice) === null ? 'inline' : 'toast';
}

export function noticeRole(notice) {
  return normaliseKind(notice.kind) === 'error' ? 'alert' : 'status';
}

/** The notice to evict: lowest seq, preferring non-errors (an error goes only when all are errors). */
function pickEviction(list) {
  const candidates = list.some((n) => n.kind !== 'error') ? list.filter((n) => n.kind !== 'error') : list;
  return candidates.reduce((oldest, n) => (n.seq < oldest.seq ? n : oldest));
}

/**
 * Add a notice or replace the one with the same key in place (same id and position, bumped seq and pulse).
 * Returns a new list; `list` is never mutated.
 */
export function upsertNotice(list, input, { nextId, nextSeq, max = NOTICE_MAX }) {
  const kind = normaliseKind(input.kind);
  const message = input.message;
  const key = input.key ?? `${kind}:${message}`;
  const scope = input.scope ?? 'app';
  const origin = input.origin ?? 'system';

  const index = list.findIndex((n) => n.key === key);
  if (index !== -1) {
    const prev = list[index];
    const next = { ...prev, kind, message, scope, origin, seq: nextSeq(), pulse: prev.pulse + 1 };
    const copy = list.slice();
    copy[index] = next;
    return { list: copy, id: prev.id, replaced: true, evicted: [] };
  }

  const notice = { id: nextId(), key, kind, message, scope, origin, seq: nextSeq(), pulse: 0 };
  let kept = list;
  const evicted = [];
  while (kept.length >= max && kept.length > 0) {
    const victim = pickEviction(kept);
    evicted.push(victim.id);
    kept = kept.filter((n) => n !== victim);
  }
  return { list: [...kept, notice], id: notice.id, replaced: false, evicted };
}

/** Remove by id; an unknown id returns the same array. */
export function removeNotice(list, id) {
  return list.some((n) => n.id === id) ? list.filter((n) => n.id !== id) : list;
}

export function removeScope(list, scope) {
  const removed = list.filter((n) => n.scope === scope).map((n) => n.id);
  return { list: removed.length ? list.filter((n) => n.scope !== scope) : list, removed };
}
