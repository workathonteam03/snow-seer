// Pure, deterministic decision engine (Invariant 1). Thresholds documented in the README.
import { matchScore } from './matchScore.js';

export const STATUS = Object.freeze({ GO: 'GO', CAUTION: 'CAUTION', NO_GO: 'NO-GO', UNKNOWN: 'UNKNOWN' });

export const SKIER_LEVELS = Object.freeze(['beginner', 'intermediate', 'expert', 'powder']);
export const DEFAULT_LEVEL = 'intermediate';

const SHARED = {
  goMinSnow: 2, // SNOW_FRESH / NOT_IDEAL reason threshold: fresh snow strictly above (cm / 24 h)
  heavyRain: 4.0, // NO-GO from (mm/h)
  lightRain: 0.1, // CAUTION from (mm/h)
  lowVisibility: 1000, // CAUTION below (m)
  avalancheSnow: 30, // AVALANCHE_RISK warning from (cm / 24 h)
  blizzardSnow: 5, // BLIZZARD_RISK (with wind ≥ cautionWind) from (cm / 24 h)
};

const match = (weights, fullSnowCm, powderBonus, windPenalty, coldPenalty) =>
  Object.freeze({
    weights: Object.freeze(weights),
    fullSnowCm,
    powderBonus,
    windPenalty: windPenalty ? Object.freeze(windPenalty) : null,
    coldPenalty: coldPenalty ? Object.freeze(coldPenalty) : null,
  });

const EXPERT_SAFETY = { cautionWind: 40, noGoWind: 65, noGoCold: -28 };

/**
 * Safety limits (vetoes) plus the Match Score parameters per level (README "Match Score").
 * Intermediate equals the spec, Beginner is stricter, Expert more tolerant; Powder Chaser has
 * Expert's limits except a lower storm-wind limit.
 */
export const SKIER_PROFILES = Object.freeze({
  beginner: Object.freeze({
    label: 'Beginner',
    idealMinTemp: -8,
    idealMaxTemp: 2,
    cautionWind: 20,
    noGoWind: 35,
    noGoCold: -15,
    match: match({ snow: 0.25, wind: 0.35, temp: 0.25, vis: 0.1, rain: 0.05 }, 5, 0, { fromKmh: 25, perKmh: 1.5, max: 30 }, { belowC: -8, perDeg: 3, max: 30 }),
    ...SHARED,
  }),
  intermediate: Object.freeze({
    label: 'Intermediate',
    idealMinTemp: -10,
    idealMaxTemp: 2,
    cautionWind: 30,
    noGoWind: 50,
    noGoCold: -20,
    match: match({ snow: 0.35, wind: 0.25, temp: 0.2, vis: 0.1, rain: 0.1 }, 10, 0, { fromKmh: 30, perKmh: 1, max: 20 }, { belowC: -10, perDeg: 2, max: 20 }),
    ...SHARED,
  }),
  expert: Object.freeze({
    label: 'Expert',
    idealMinTemp: -12,
    idealMaxTemp: -3,
    ...EXPERT_SAFETY,
    match: match({ snow: 0.45, wind: 0.2, temp: 0.2, vis: 0.1, rain: 0.05 }, 20, 15, null, null),
    ...SHARED,
  }),
  powder: Object.freeze({
    label: 'Powder Chaser',
    idealMinTemp: -12,
    idealMaxTemp: -3,
    ...EXPERT_SAFETY,
    noGoWind: 55,
    match: match({ snow: 0.6, wind: 0.15, temp: 0.15, vis: 0.05, rain: 0.05 }, 25, 25, null, null),
    ...SHARED,
  }),
});

/** Match Score thresholds: GO from 75, CAUTION from 45, NO-GO below. */
export const SCORE_THRESHOLDS = Object.freeze({ GO: 75, CAUTION: 45 });
/** Highest displayed score per status, so the ring never contradicts the badge. */
export const SCORE_CAPS = Object.freeze({ GO: 100, CAUTION: 74, 'NO-GO': 44 });

const RANKS = { 'NO-GO': 3, CAUTION: 2, GO: 1, UNKNOWN: 0 };
export function statusRank(status) {
  return RANKS[status] ?? 0;
}

/** Status the Match Score alone gives (no vetoes). */
export function statusFromScore(raw) {
  if (raw >= SCORE_THRESHOLDS.GO) return STATUS.GO;
  if (raw >= SCORE_THRESHOLDS.CAUTION) return STATUS.CAUTION;
  return STATUS.NO_GO;
}

/** Cap a raw score to its status (upper cap only); null for UNKNOWN or a null raw. */
export function clampScoreToStatus(raw, status) {
  const cap = SCORE_CAPS[status];
  if (raw === null || raw === undefined || cap === undefined) return null;
  return Math.min(raw, cap);
}

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
/** Compact number for messages: 55 → "55", 50.1 → "50.1", -4.55 → "-4.6". */
const fmt = (n) => String(Math.round(n * 10) / 10);

const reason = (code, factor, severity, message) => ({ code, factor, severity, message });
const alert = (code, level, title, message) => ({ code, level, title, message });

/**
 * Hybrid status (README "Rule order"): a NO-GO safety trigger vetoes; missing core data gives
 * CAUTION; otherwise the Match Score decides, and a CAUTION trigger caps GO at CAUTION.
 * The displayed `score` is the raw Match Score capped to its status (`SCORE_CAPS`).
 */
export function evaluateConditions(conditions, level = DEFAULT_LEVEL) {
  const p = SKIER_PROFILES[level];
  if (!p) throw new RangeError(`Unknown skier level: ${level}`);

  if (!conditions) {
    return {
      status: STATUS.UNKNOWN,
      level,
      score: null,
      rawScore: null,
      reasons: [reason('NO_DATA', 'data', 'info', 'No forecast data for this date.')],
      alerts: [],
    };
  }

  const { temperatureC: t, snowfallCm: snow, windKmh: wind, visibilityM: vis, rainMmH: rain } = conditions;
  const noGo = [];
  const caution = [];
  const alerts = [];

  // 1. NO-GO vetoes – each one raises a danger alert (Invariant 2).
  if (isNum(wind) && wind > p.noGoWind) {
    const msg = `Wind ${fmt(wind)} km/h is above the ${fmt(p.noGoWind)} km/h limit`;
    noGo.push(reason('WIND_EXTREME', 'wind', 'no-go', msg));
    alerts.push(alert('WIND_EXTREME', 'danger', 'Storm-force wind', msg));
  }
  if (isNum(t) && t < p.noGoCold) {
    const msg = `Temperature ${fmt(t)} °C is below the ${fmt(p.noGoCold)} °C limit`;
    noGo.push(reason('COLD_EXTREME', 'temperature', 'no-go', msg));
    alerts.push(alert('COLD_EXTREME', 'danger', 'Extreme cold', msg));
  }
  if (isNum(rain) && rain >= p.heavyRain) {
    const msg = `Rain ${fmt(rain)} mm/h is at or above the ${fmt(p.heavyRain)} mm/h heavy-rain limit`;
    noGo.push(reason('RAIN_HEAVY', 'rain', 'no-go', msg));
    alerts.push(alert('RAIN_HEAVY', 'danger', 'Heavy rain – wet-snow avalanche risk', msg));
  }

  // 2. CAUTION caps.
  if (isNum(wind) && wind >= p.cautionWind && wind <= p.noGoWind) {
    caution.push(reason('WIND_STRONG', 'wind', 'caution', `Wind ${fmt(wind)} km/h is between ${fmt(p.cautionWind)} and ${fmt(p.noGoWind)} km/h`));
  }
  if (isNum(rain) && rain >= p.lightRain && rain < p.heavyRain) {
    caution.push(reason('RAIN_LIGHT', 'rain', 'caution', `Light rain ${fmt(rain)} mm/h (from ${fmt(p.lightRain)} mm/h)`));
  }
  if (isNum(vis) && vis < p.lowVisibility) {
    caution.push(reason('VISIBILITY_LOW', 'visibility', 'caution', `Visibility ${Math.round(vis)} m is below ${p.lowVisibility} m`));
  }

  // Snow-related alerts on top of the status.
  if (isNum(snow) && snow >= p.avalancheSnow) {
    alerts.push(alert('AVALANCHE_RISK', 'warning', 'Heavy fresh snow – avalanche risk', `${fmt(snow)} cm of fresh snow in 24 h (from ${p.avalancheSnow} cm)`));
  }
  if (isNum(snow) && snow >= p.blizzardSnow && isNum(wind) && wind >= p.cautionWind) {
    alerts.push(alert('BLIZZARD_RISK', 'danger', 'Blizzard risk', `${fmt(snow)} cm of snow with wind ${fmt(wind)} km/h`));
  }

  const raw = matchScore(conditions, p);
  const result = (status, reasons) => ({ status, level, score: clampScoreToStatus(raw, status), rawScore: raw, reasons, alerts });

  // 3. A NO-GO veto always wins.
  if (noGo.length) return result(STATUS.NO_GO, [...noGo, ...caution]);

  // Explanatory reasons (they no longer gate GO; the score does).
  const missing = [];
  const notIdeal = [];
  const good = [];
  if (!isNum(t)) missing.push('temperature');
  else if (t >= p.idealMinTemp && t <= p.idealMaxTemp) good.push(reason('TEMP_GOOD', 'temperature', 'go', `Temperature ${fmt(t)} °C is within ${fmt(p.idealMinTemp)} … ${fmt(p.idealMaxTemp)} °C`));
  else notIdeal.push(reason('NOT_IDEAL', 'temperature', 'caution', `Temperature ${fmt(t)} °C is outside the ideal ${fmt(p.idealMinTemp)} … ${fmt(p.idealMaxTemp)} °C`));

  if (!isNum(snow)) missing.push('snowfall');
  else if (snow > p.goMinSnow) good.push(reason('SNOW_FRESH', 'snow', 'go', `Fresh snow ${fmt(snow)} cm is above ${fmt(p.goMinSnow)} cm`));
  else notIdeal.push(reason('NOT_IDEAL', 'snow', 'caution', `Fresh snow ${fmt(snow)} cm is not above ${fmt(p.goMinSnow)} cm`));

  if (!isNum(wind)) missing.push('wind');
  else if (wind < p.cautionWind) good.push(reason('WIND_CALM', 'wind', 'go', `Wind ${fmt(wind)} km/h is below ${fmt(p.cautionWind)} km/h`));

  // 4. Without the core values the score is unreliable → CAUTION.
  if (missing.length) {
    const incomplete = reason('INCOMPLETE_DATA', 'data', 'info', `Forecast data missing for ${missing.join(', ')}; GO cannot be confirmed`);
    return result(STATUS.CAUTION, [...caution, ...notIdeal, incomplete]);
  }

  // 5. The score decides; a CAUTION trigger caps GO at CAUTION (it never lifts a NO-GO-by-score).
  const scoreStatus = statusFromScore(raw);
  if (scoreStatus === STATUS.NO_GO) {
    const notWorth = reason('NOT_WORTH_IT', 'score', 'no-go', `Match Score ${raw} is below ${SCORE_THRESHOLDS.CAUTION} – not worth the trip`);
    return result(STATUS.NO_GO, [notWorth, ...caution, ...notIdeal]);
  }
  if (scoreStatus === STATUS.CAUTION || caution.length) {
    const reasons = [...caution, ...notIdeal];
    if (reasons.length === 0) reasons.push(reason('SCORE_MODEST', 'score', 'caution', `Match Score ${raw} is below ${SCORE_THRESHOLDS.GO}`));
    return result(STATUS.CAUTION, reasons);
  }
  return result(STATUS.GO, good);
}

/** Displayed 0–100 Match Score (capped to its status), or `null` when the status is UNKNOWN. */
export function scoreConditions(conditions, level = DEFAULT_LEVEL) {
  return evaluateConditions(conditions, level).score;
}

/** Flatten every row's alerts, tagged with its resort: danger first, then by resort name. */
export function collectAlerts(rows) {
  const out = [];
  for (const { resort, decision } of rows) {
    for (const a of decision?.alerts ?? []) out.push({ ...a, resortId: resort.id, resortName: resort.name });
  }
  const levelRank = (l) => (l === 'danger' ? 0 : 1);
  return out.sort((x, y) => levelRank(x.level) - levelRank(y.level) || x.resortName.localeCompare(y.resortName, 'en'));
}
