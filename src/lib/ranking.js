// Pure ranking of dashboard rows: status, then raw score, then distance, then name (D2).

/** Display order (best first). Not `statusRank`, which ranks severity. */
export const STATUS_ORDER = Object.freeze({ GO: 0, CAUTION: 1, 'NO-GO': 2, UNKNOWN: 3 });

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const statusOrder = (row) => STATUS_ORDER[row?.decision?.status] ?? STATUS_ORDER.UNKNOWN;

/** Ascending comparator with non-finite values last. */
function compareNumbersLast(a, b) {
  if (isNum(a) && isNum(b)) return a - b;
  if (isNum(a)) return -1;
  if (isNum(b)) return 1;
  return 0;
}

/** The uncapped raw score ranks rows; hand-built rows without one fall back to the displayed score. */
const rankKey = (row) => (isNum(row.rawScore) ? row.rawScore : row.score);

/** GO < CAUTION < NO-GO < UNKNOWN, raw score descending (null last), distance ascending, name. */
export function compareRows(a, b) {
  const ka = rankKey(a);
  const kb = rankKey(b);
  return (
    statusOrder(a) - statusOrder(b) ||
    compareNumbersLast(isNum(ka) ? -ka : null, isNum(kb) ? -kb : null) ||
    compareNumbersLast(a.resort?.distanceKm, b.resort?.distanceKm) ||
    String(a.resort?.name ?? '').localeCompare(String(b.resort?.name ?? ''), 'en')
  );
}

/** A new, ranked array; the input is not mutated. */
export function rankRows(rows) {
  return [...(rows ?? [])].sort(compareRows);
}

/** Keep `currentId` when it is still listed, otherwise the first (top-ranked) row, otherwise null. */
export function pickSelection(rows, currentId) {
  const list = rows ?? [];
  if (currentId != null && list.some((r) => r.resort.id === currentId)) return currentId;
  return list[0]?.resort.id ?? null;
}
