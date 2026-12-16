// One-line summary of a decision's reasons for the decision card (D11).

const NO_DATA = 'No forecast data for this date.';

const PHRASES = {
  SNOW_FRESH: 'fresh snow',
  WIND_CALM: 'light winds',
  TEMP_GOOD: 'comfortable temperatures',
  WIND_STRONG: 'strong winds',
  WIND_EXTREME: 'storm-force wind',
  COLD_EXTREME: 'extreme cold',
  RAIN_HEAVY: 'heavy rain',
  RAIN_LIGHT: 'light rain',
  VISIBILITY_LOW: 'low visibility',
  NOT_WORTH_IT: 'not worth the trip',
  SCORE_MODEST: 'a modest Match Score',
  INCOMPLETE_DATA: 'incomplete forecast data',
  GUST_STRONG: 'strong gusts',
  GUST_EXTREME: 'lift-closing gusts',
  BASE_THIN: 'a thin snow base',
  BASE_BARE: 'no snow on the ground',
  SNOW_BASE: 'a solid snow base',
  PARTIAL_DATA: 'partial data',
};

const NOT_IDEAL = { temperature: 'temperatures outside the ideal range', snow: 'little fresh snow' };

// Fixed phrase order (the D11 table order): good news first, then the problems.
const ORDER = [
  PHRASES.SNOW_FRESH,
  PHRASES.SNOW_BASE,
  PHRASES.WIND_CALM,
  PHRASES.TEMP_GOOD,
  PHRASES.NOT_WORTH_IT,
  PHRASES.WIND_STRONG,
  PHRASES.GUST_STRONG,
  PHRASES.WIND_EXTREME,
  PHRASES.GUST_EXTREME,
  PHRASES.COLD_EXTREME,
  PHRASES.RAIN_HEAVY,
  PHRASES.BASE_BARE,
  PHRASES.RAIN_LIGHT,
  PHRASES.VISIBILITY_LOW,
  PHRASES.BASE_THIN,
  NOT_IDEAL.temperature,
  NOT_IDEAL.snow,
  PHRASES.SCORE_MODEST,
  PHRASES.INCOMPLETE_DATA,
  PHRASES.PARTIAL_DATA,
];

const STATUS_SENTENCE = {
  GO: 'Good conditions for a ski day.',
  CAUTION: 'Skiable, but not ideal.',
  'NO-GO': 'Conditions are dangerous or very unpleasant.',
  UNKNOWN: NO_DATA,
};

function phraseFor(reason) {
  if (reason?.code === 'NOT_IDEAL') return NOT_IDEAL[reason.factor] ?? null;
  return PHRASES[reason?.code] ?? null;
}

/** "A, b and c." from the reasons, without duplicates, in the fixed phrase order. */
export function summarizeDecision(decision) {
  if (!decision) return NO_DATA;
  const reasons = decision.reasons ?? [];
  if (reasons.some((r) => r.code === 'NO_DATA')) return NO_DATA;
  const found = new Set(reasons.map(phraseFor).filter(Boolean));
  const phrases = ORDER.filter((p) => found.has(p));
  if (phrases.length === 0) return STATUS_SENTENCE[decision.status] ?? NO_DATA;
  const text = phrases.length === 1 ? phrases[0] : `${phrases.slice(0, -1).join(', ')} and ${phrases.at(-1)}`;
  return `${text[0].toUpperCase()}${text.slice(1)}.`;
}
