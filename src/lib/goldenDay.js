// Pure 7-day outlook and GOLDEN SKI DAY (README "Golden ski day").
import { evaluateConditions } from './decision.js';
import { hasPowderAlarm } from './matchScore.js';

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const round1 = (n) => Math.round(n * 10) / 10;
const ELIGIBLE = new Set(['GO', 'CAUTION']);

/** One WeekDay per DayConditions (same order), scored for `level`. */
export function buildWeek(days, level) {
  return (days ?? []).map((day) => {
    const { status, score, rawScore } = evaluateConditions(day, level);
    return {
      date: day.date,
      status,
      score,
      rawScore,
      snowfallCm: day.snowfallCm,
      windKmh: day.windKmh,
      powderAlarm: hasPowderAlarm(day),
    };
  });
}

const snowKey = (d) => (isNum(d.snowfallCm) ? round1(d.snowfallCm) : -Infinity);
const windKey = (d) => (isNum(d.windKmh) ? d.windKmh : Infinity);

const rawKey = (d) => (isNum(d.rawScore) ? d.rawScore : d.score);

/** Better first: higher raw score, then more snow (as displayed), then less wind, then the earlier date. */
export function isBetterDay(a, b) {
  if (rawKey(a) !== rawKey(b)) return rawKey(a) > rawKey(b);
  if (snowKey(a) !== snowKey(b)) return snowKey(a) > snowKey(b);
  if (windKey(a) !== windKey(b)) return windKey(a) < windKey(b);
  return a.date < b.date;
}

/** The GOLDEN SKI DAY of a week: GO and CAUTION days only (a golden NO-GO would contradict the badge). */
export function findGoldenDay(week) {
  let best = null;
  for (const day of week ?? []) {
    if (!day || !ELIGIBLE.has(day.status) || !isNum(day.score)) continue;
    if (!best || isBetterDay(day, best)) best = day;
  }
  return best;
}
