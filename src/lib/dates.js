// Local calendar-date helpers. Dates are always local, never UTC-shifted (Invariant 10).

const pad2 = (n) => String(n).padStart(2, '0');

/** `YYYY-MM-DD` from the LOCAL date parts of `d` (never `toISOString`, which is UTC). */
export function toISODate(d) {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

export function todayISO(now = new Date()) {
  return toISODate(now);
}

function parseISODate(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso));
  if (!m) throw new RangeError(`Invalid ISO date: ${iso}`);
  // Noon avoids any DST edge turning the date into the neighbouring day.
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12);
}

export function addDaysISO(iso, n) {
  const d = parseISODate(iso);
  d.setDate(d.getDate() + n);
  return toISODate(d);
}

const labelFormat = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });

/** e.g. `"Thu 17 Dec"`. */
export function formatDayLabel(iso) {
  const parts = labelFormat.formatToParts(parseISODate(iso));
  const get = (type) => parts.find((p) => p.type === type)?.value ?? '';
  return `${get('weekday')} ${get('day')} ${get('month')}`;
}

/** `date` moved forward to `today` when it is missing or already past. */
export function rollToToday(date, today) {
  return date == null || date < today ? today : date;
}

/** Which day button matches `date`: 'today', 'tomorrow' or 'other'. */
export function dayChoice(date, today) {
  if (date === today) return 'today';
  if (date === addDaysISO(today, 1)) return 'tomorrow';
  return 'other';
}

/**
 * How far `iso` is from `todayIso`: "Today", "Tomorrow" or "In N days" (N = 2..6), and '' for a past or later date or
 * for input that is not an ISO date. Pure: the caller passes today's date in.
 */
export function relativeDayLabel(iso, todayIso) {
  try {
    for (let n = 0; n <= 6; n += 1) {
      if (addDaysISO(todayIso, n) !== iso) continue;
      if (n === 0) return 'Today';
      return n === 1 ? 'Tomorrow' : `In ${n} days`;
    }
  } catch {
    // `todayIso` is not an ISO date, so there is nothing to compare with.
  }
  return '';
}

/** Hero headline that never contradicts the chosen date (D6). */
export function heroTitle(date, today) {
  const choice = dayChoice(date, today);
  if (choice === 'today') return 'Is today a ski day?';
  if (choice === 'tomorrow') return 'Is tomorrow a ski day?';
  return `Is ${formatDayLabel(date)} a ski day?`;
}
