import { formatDayLabel } from './dates.js';
import { isBetterDay } from './goldenDay.js';
import { countLabel } from './resortFacts.js';
import { statusLabel } from './statusLabel.js';

const distanceKey = ({ resort }) => (Number.isFinite(resort.distanceKm) ? resort.distanceKm : Infinity);

function isBetterRow(a, b) {
  if (isBetterDay(a.goldenDay, b.goldenDay)) return true;
  if (isBetterDay(b.goldenDay, a.goldenDay)) return false;
  if (distanceKey(a) !== distanceKey(b)) return distanceKey(a) < distanceKey(b);
  return a.resort.name.localeCompare(b.resort.name, 'en') < 0;
}

export function bestOfWeek(rows, today) {
  let best = null;
  for (const row of rows) {
    if (!row.goldenDay || row.goldenDay.date < today) continue;
    if (!best || isBetterRow(row, best)) best = row;
  }
  return best && { row: best, day: best.goldenDay };
}

export function bestWeekView(state, today) {
  const { location, loading, weatherError, rows } = state;
  const hidden = !location || loading.resorts || loading.weather || Boolean(weatherError) || rows.length === 0;
  const scope = `the ${countLabel(rows.length, 'listed resort', 'listed resorts')}`;
  const best = bestOfWeek(rows, today);
  if (!best) return { hidden, lead: `No golden ski day this week at ${scope}.`, link: null, tail: '' };
  const { row, day } = best;
  return {
    hidden,
    lead: `Best this week of ${scope}: `,
    link: { resortId: row.resort.id, date: day.date, text: `${row.resort.name} on ${formatDayLabel(day.date)}` },
    tail: ` (${statusLabel(day.status)}, score ${day.score}).`,
  };
}
