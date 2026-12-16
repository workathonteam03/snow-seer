// Pure per-level Match Score (0–100). It receives the level profile as an argument and never
// imports decision.js, so the two modules cannot form an import cycle (Invariant I1).

/** Fresh snow strictly above this (cm / 24 h) raises the powder alarm. */
export const POWDER_CM = 15;
/** Score of an optional factor whose forecast value is missing. */
export const NEUTRAL = 0.5;

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const clamp01 = (x) => Math.min(1, Math.max(0, x));

/** True only when the (already rounded) day snowfall is a finite number above POWDER_CM. */
export function hasPowderAlarm(conditions) {
  const snow = conditions?.snowfallCm;
  return isNum(snow) && snow > POWDER_CM;
}

/**
 * Snow factor in [0,1]: fresh snow (3-day weighted, falling back to the 24 h snowfall) gives a
 * diminishing-returns curve 1 − exp(−fresh / freshK), capped at the avalanche limit; the base
 * depth gives depth / baseFullCm. Both known → blended by `freshShare`. Null when both unknown.
 */
export function snowFactor(conditions, p) {
  const { freshSnowCm, snowfallCm, snowDepthCm } = conditions;
  const fresh = isNum(freshSnowCm) ? freshSnowCm : snowfallCm;
  const { freshShare, freshK, baseFullCm } = p.match;
  const freshF = isNum(fresh) ? 1 - Math.exp(-Math.min(Math.max(fresh, 0), p.avalancheSnow) / freshK) : null;
  const baseF = isNum(snowDepthCm) ? clamp01(snowDepthCm / baseFullCm) : null;
  if (freshF !== null && baseF !== null) return clamp01(freshShare * freshF + (1 - freshShare) * baseF);
  if (freshF !== null) return clamp01(freshF);
  return baseF;
}

const windFactor = (wind, p) => (wind <= p.comfortWind ? 1 : 1 - (wind - p.comfortWind) / (p.noGoWind - p.comfortWind));

function tempFactor(tf, p) {
  if (tf >= p.idealMinTemp && tf <= p.idealMaxTemp) return 1;
  if (tf < p.idealMinTemp) return 1 - (p.idealMinTemp - tf) / (p.idealMinTemp - p.noGoCold);
  return 1 - (tf - p.idealMaxTemp) / p.warmSpanC;
}

const gustFactor = (gust, p) => (gust <= p.cautionGust ? 1 : 1 - (gust - p.cautionGust) / (p.noGoGust - p.cautionGust));

/**
 * Match Score for one day and one level profile `p` (README "Match Score"): 100 × the weighted
 * mean of six factors, each clamped to [0,1]. Snow, wind and temperature (feels-like when known)
 * are core: a missing one is dropped and the weights renormalised (the decision then caps at
 * CAUTION). Visibility, rain and gusts are optional: a missing one scores NEUTRAL. Wind and
 * temperature plateau over their comfort ranges. No core factor known → 0. Integer 0–100; null
 * conditions → null.
 */
export function matchScore(conditions, p) {
  const factors = matchFactors(conditions, p);
  if (!factors) return null;
  const { totalWeight, parts } = factors;
  if (!parts.length) return 0;
  const raw = (100 * parts.reduce((sum, { weight, factor }) => sum + weight * factor, 0)) / totalWeight;
  return Math.min(100, Math.max(0, Math.round(raw)));
}

/**
 * The factors behind `matchScore`, in its summing order (snow, wind, temp, vis, rain, gust):
 * `{ totalWeight, parts: [{ key, weight, factor, known }] }` with `factor` clamped to [0,1]. A missing core
 * factor is left out; a missing optional one scores NEUTRAL with `known: false`. No core factor
 * known → empty `parts`. Null conditions → null.
 */
export function matchFactors(conditions, p) {
  if (!conditions) return null;
  const {
    temperatureC: t,
    feelsLikeC: feels,
    windKmh: wind,
    visibilityM: vis,
    rainMmH: rain,
    gustKmh: gust,
  } = conditions;
  const w = p.match.weights;
  const part = (key, factor, known = true) => ({ key, weight: w[key], factor: clamp01(factor), known });
  const optional = (key, value, factor) => (isNum(value) ? part(key, factor(value)) : part(key, NEUTRAL, false));

  const parts = [];
  const snow = snowFactor(conditions, p);
  if (snow !== null) parts.push(part('snow', snow));
  if (isNum(wind)) parts.push(part('wind', windFactor(wind, p)));
  const tf = isNum(feels) ? feels : t;
  if (isNum(tf)) parts.push(part('temp', tempFactor(tf, p)));
  if (!parts.length) return { totalWeight: 0, parts };

  parts.push(optional('vis', vis, (v) => v / 5000));
  parts.push(optional('rain', rain, (r) => 1 - r / p.heavyRain));
  parts.push(optional('gust', gust, (g) => gustFactor(g, p)));

  const totalWeight = parts.reduce((sum, { weight }) => sum + weight, 0);
  return { totalWeight, parts };
}
