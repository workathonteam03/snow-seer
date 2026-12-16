// Pure per-level Match Score (0–100). It receives the level profile as an argument and never
// imports decision.js, so the two modules cannot form an import cycle (Invariant I1).

/** Fresh snow strictly above this (cm / 24 h) raises the powder alarm and the powder bonus. */
export const POWDER_CM = 15;

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const clamp01 = (x) => Math.min(1, Math.max(0, x));

/** True only when the (already rounded) day snowfall is a finite number above POWDER_CM. */
export function hasPowderAlarm(conditions) {
  const snow = conditions?.snowfallCm;
  return isNum(snow) && snow > POWDER_CM;
}

/**
 * Match Score for one day and one level profile `p` (README "Match Score"):
 * base = 100 × weighted mean of the known factors (each clamped to [0,1]; unknown factors are
 * dropped and the weights renormalised; none known → 0), plus the powder bonus above POWDER_CM,
 * minus the level's wind and cold penalties. Integer, clamped to 0–100. Null conditions → null.
 */
export function matchScore(conditions, p) {
  if (!conditions) return null;
  const { temperatureC: t, snowfallCm: snow, windKmh: wind, visibilityM: vis, rainMmH: rain } = conditions;
  const { weights: w, fullSnowCm, powderBonus, windPenalty, coldPenalty } = p.match;

  const parts = [];
  if (isNum(snow)) parts.push([w.snow, snow / fullSnowCm]);
  if (isNum(wind)) parts.push([w.wind, 1 - wind / p.noGoWind]);
  if (isNum(t)) {
    const outside = t < p.idealMinTemp ? p.idealMinTemp - t : t > p.idealMaxTemp ? t - p.idealMaxTemp : 0;
    parts.push([w.temp, 1 - outside / 8]);
  }
  if (isNum(vis)) parts.push([w.vis, vis / 5000]);
  if (isNum(rain)) parts.push([w.rain, 1 - rain / p.heavyRain]);

  const weight = parts.reduce((sum, [wt]) => sum + wt, 0);
  const base = weight > 0 ? (100 * parts.reduce((sum, [wt, f]) => sum + wt * clamp01(f), 0)) / weight : 0;
  const bonus = isNum(snow) && snow > POWDER_CM ? powderBonus : 0;

  let penalty = 0;
  if (windPenalty && isNum(wind)) penalty += Math.min(windPenalty.max, windPenalty.perKmh * Math.max(0, wind - windPenalty.fromKmh));
  if (coldPenalty && isNum(t)) penalty += Math.min(coldPenalty.max, coldPenalty.perDeg * Math.max(0, coldPenalty.belowC - t));

  return Math.min(100, Math.max(0, Math.round(base + bonus - penalty)));
}
