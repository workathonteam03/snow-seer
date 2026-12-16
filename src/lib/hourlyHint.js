// Pure: one plain-language hint for the hourly chart. Uses the decision engine's limits and operators
// (SKIER_PROFILES; >= caution wind, > no-go wind, < low visibility, < no-go cold).
import { CHART_HOURS } from '../config.js';
import { DEFAULT_LEVEL, SKIER_PROFILES } from './decision.js';

/** Safety first: the first factor with a finding wins. */
export const HINT_PRIORITY = Object.freeze(['wind', 'visibility', 'snow', 'temperature']);

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const pad2 = (n) => String(n).padStart(2, '0');
const hh = (hour) => `${pad2(hour)}:00`;
const round1 = (n) => Math.round(n * 10) / 10;

const FIELD = { wind: 'windKmh', visibility: 'visibilityM', snow: 'snowfallCm', temperature: 'temperatureC' };

const BAD = {
  wind: (v, p) => v >= p.cautionWind,
  visibility: (v, p) => v < p.lowVisibility,
  snow: (v) => v > 0,
  temperature: (v, p) => v > p.idealMaxTemp || v < p.noGoCold,
};

/**
 * Classify one factor over its known hours (null hours are skipped, never good or bad).
 * Returns null when nothing is bad, otherwise { kind, hour, after, known }.
 */
function classify(known) {
  if (known.length === 0 || !known.some((k) => k.bad)) return null;
  if (known.every((k) => k.bad)) return { kind: 'steady', hour: null, after: null };
  if (!known[0].bad) {
    const i = known.findIndex((k) => k.bad);
    return { kind: 'onset', hour: known[i].hour, after: known[i - 1].hour };
  }
  if (!known[known.length - 1].bad) {
    let i = known.length - 1;
    while (i > 0 && !known[i - 1].bad) i -= 1;
    return { kind: 'clears', hour: known[i].hour, after: null };
  }
  const firstGood = known.findIndex((k) => !k.bad);
  const i = known.findIndex((k, j) => j > firstGood && k.bad);
  return { kind: 'persists', hour: known[i].hour, after: null };
}

function windText(kind, finding, badFrom, p) {
  const peak = Math.max(...badFrom.map((k) => k.value));
  const limit =
    peak > p.noGoWind ? `above the ${p.noGoWind} km/h ${p.label} limit` : `${p.label} limit ${p.cautionWind}`;
  const up = Math.round(peak);
  if (kind === 'onset') return `Wind picks up after ${hh(finding.after)} (up to ${up} km/h; ${limit}).`;
  if (kind === 'clears') return `Wind eases by ${hh(finding.hour)}.`;
  if (kind === 'persists') return `Wind stays strong into the afternoon (up to ${up} km/h).`;
  return `Strong wind all day (up to ${up} km/h; ${limit}).`;
}

function visibilityText(kind, finding) {
  if (kind === 'onset') return `Visibility drops below 1 km after ${hh(finding.after)}.`;
  if (kind === 'clears') return `Visibility clears by ${hh(finding.hour)}.`;
  if (kind === 'persists') return `Poor visibility returns from ${hh(finding.hour)}.`;
  return 'Visibility below 1 km all day.';
}

function snowText(kind, finding, badFrom) {
  const total = round1(badFrom.reduce((a, k) => a + k.value, 0));
  if (kind === 'onset') return `Snow starts after ${hh(finding.after)} (${total} cm by ${hh(CHART_HOURS.to)}).`;
  if (kind === 'clears') return `Snow stops by ${hh(finding.hour)}.`;
  if (kind === 'persists') return `Snow showers return from ${hh(finding.hour)}.`;
  return `Snowing all day (${total} cm from ${hh(CHART_HOURS.from)} to ${hh(CHART_HOURS.to)}).`;
}

function temperatureText(kind, finding, known, p) {
  if (kind === 'persists') return `Temperatures leave the ${p.label} range again from ${hh(finding.hour)}.`;
  let sample;
  if (kind === 'onset') sample = known.find((k) => k.hour === finding.hour);
  else if (kind === 'clears') sample = known.filter((k) => k.bad && k.hour < finding.hour).at(-1);
  else sample = known[0];
  const warm = sample.value > p.idealMaxTemp;
  if (kind === 'onset') {
    return warm
      ? `Warms above ${p.idealMaxTemp} °C after ${hh(finding.after)} - softer snow later.`
      : `Turns colder than ${p.noGoCold} °C after ${hh(finding.after)}.`;
  }
  if (kind === 'clears')
    return warm
      ? `Cools below ${p.idealMaxTemp} °C by ${hh(finding.hour)}.`
      : `Colder than ${p.noGoCold} °C until ${hh(finding.hour)}.`;
  return warm ? `Above ${p.idealMaxTemp} °C all day.` : `Colder than ${p.noGoCold} °C all day.`;
}

/**
 * The single most important change of the day for `level` (wind > visibility > snow > temperature).
 * `hours` are sliceDayHours samples; `hour` is the local hour the chart marks (null for steady/calm/nodata).
 */
export function deriveHourlyHint(hours, level = DEFAULT_LEVEL) {
  const p = SKIER_PROFILES[level];
  if (!p) throw new RangeError(`Unknown skier level: ${level}`);
  const list = Array.isArray(hours) ? hours : [];
  if (!list.some((s) => Object.values(FIELD).some((f) => isNum(s?.[f])))) {
    return { factor: null, kind: 'nodata', hour: null, text: 'No hourly forecast for this day.' };
  }

  for (const factor of HINT_PRIORITY) {
    const known = list
      .filter((s) => isNum(s?.[FIELD[factor]]))
      .map((s) => ({ hour: s.hour, value: s[FIELD[factor]], bad: BAD[factor](s[FIELD[factor]], p) }));
    const finding = classify(known);
    if (!finding) continue;
    const { kind, hour } = finding;
    const badFrom = known.filter((k) => k.bad && (hour === null || k.hour >= hour));
    let text;
    if (factor === 'wind') text = windText(kind, finding, badFrom, p);
    else if (factor === 'visibility') text = visibilityText(kind, finding);
    else if (factor === 'snow') text = snowText(kind, finding, badFrom);
    else text = temperatureText(kind, finding, known, p);
    return { factor, kind, hour, text };
  }
  return {
    factor: null,
    kind: 'calm',
    hour: null,
    text: `Steady conditions from ${hh(CHART_HOURS.from)} to ${hh(CHART_HOURS.to)}.`,
  };
}
