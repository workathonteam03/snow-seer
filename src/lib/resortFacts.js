/** Region display name for an ISO 3166-1 alpha-2 code, or undefined when the code is not valid. */
export function countryName(code, locale = 'en') {
  if (typeof code !== 'string' || !/^[A-Za-z]{2}$/.test(code)) return undefined;
  const upper = code.toUpperCase();
  try {
    return new Intl.DisplayNames([locale], { type: 'region' }).of(upper) ?? upper;
  } catch {
    return upper;
  }
}

const isCount = (v) => Number.isInteger(v) && v >= 0;

/** Bundled OpenSkiMap facts of a resort; unknown ones are omitted (a real 0 is kept). */
export function resortFacts(resort) {
  const facts = {};
  const name = countryName(resort?.country);
  if (name) facts.country = { code: resort.country.toUpperCase(), name };
  if (isCount(resort?.lifts)) facts.lifts = resort.lifts;
  if (isCount(resort?.runs)) facts.runs = resort.runs;
  return facts;
}

/** "1 lift" / "12 lifts". */
export function countLabel(n, one, many) {
  return `${n} ${n === 1 ? one : many}`;
}

/** "18 lifts · 55 runs" / "1 lift" / "0 runs"; null when neither count is known. */
export function liftsRunsLabel(resort) {
  const { lifts, runs } = resortFacts(resort);
  const parts = [];
  if (lifts !== undefined) parts.push(countLabel(lifts, 'lift', 'lifts'));
  if (runs !== undefined) parts.push(countLabel(runs, 'run', 'runs'));
  return parts.length > 0 ? parts.join(' · ') : null;
}
