// Pure, deterministic decision engine (Invariant 1). Thresholds documented in the README.
import { matchScore } from './matchScore.js';

export const STATUS = Object.freeze({ GO: 'GO', CAUTION: 'CAUTION', NO_GO: 'NO-GO', UNKNOWN: 'UNKNOWN' });

export const SKIER_LEVELS = Object.freeze(['beginner', 'intermediate', 'expert', 'powder']);
export const DEFAULT_LEVEL = 'intermediate';

const SHARED = {
  goMinSnow: 2, // SNOW_FRESH / NOT_IDEAL reason threshold: fresh snow strictly above (cm, 3-day weighted)
  heavyRain: 4.0, // NO-GO from (mm/h)
  lightRain: 0.1, // CAUTION from (mm/h)
  lowVisibility: 1000, // CAUTION below (m)
  avalancheSnow: 30, // AVALANCHE_RISK warning from (cm / 24 h); also the cap of the fresh-snow factor
  blizzardSnow: 5, // BLIZZARD_RISK (with wind ≥ cautionWind) from (cm / 24 h)
  bareBaseCm: 5, // BASE_BARE NO-GO below (known depth only)
  thinBaseCm: 20, // BASE_THIN CAUTION below (known depth only)
  solidBaseCm: 50, // SNOW_BASE reason from
};

const match = (weights, { freshShare, freshK }) =>
  Object.freeze({
    weights: Object.freeze(weights),
    freshShare,
    freshK,
    baseFullCm: 100,
  });

const EXPERT_SAFETY = { cautionWind: 40, noGoWind: 65, noGoCold: -28 };

/**
 * Safety limits (vetoes) plus the Match Score parameters per level (README "Match Score").
 * Intermediate equals the spec, Beginner is stricter, Expert more tolerant; Powder Chaser has
 * Expert's limits except a lower storm-wind and gust limit.
 */
export const SKIER_PROFILES = Object.freeze({
  beginner: Object.freeze({
    label: 'Beginner',
    idealMinTemp: -8,
    idealMaxTemp: 2,
    cautionWind: 20,
    noGoWind: 35,
    noGoCold: -15,
    comfortWind: 15,
    cautionGust: 45,
    noGoGust: 60,
    warmSpanC: 10,
    match: match(
      { snow: 0.25, wind: 0.25, temp: 0.25, vis: 0.1, rain: 0.1, gust: 0.05 },
      { freshShare: 0.3, freshK: 5 },
    ),
    ...SHARED,
  }),
  intermediate: Object.freeze({
    label: 'Intermediate',
    idealMinTemp: -10,
    idealMaxTemp: 2,
    cautionWind: 30,
    noGoWind: 50,
    noGoCold: -20,
    comfortWind: 20,
    cautionGust: 60,
    noGoGust: 80,
    warmSpanC: 10,
    match: match({ snow: 0.35, wind: 0.2, temp: 0.2, vis: 0.1, rain: 0.1, gust: 0.05 }, { freshShare: 0.5, freshK: 8 }),
    ...SHARED,
  }),
  expert: Object.freeze({
    label: 'Expert',
    idealMinTemp: -12,
    idealMaxTemp: -3,
    ...EXPERT_SAFETY,
    comfortWind: 25,
    cautionGust: 70,
    noGoGust: 95,
    warmSpanC: 10,
    match: match(
      { snow: 0.4, wind: 0.15, temp: 0.15, vis: 0.1, rain: 0.1, gust: 0.1 },
      { freshShare: 0.65, freshK: 12 },
    ),
    ...SHARED,
  }),
  powder: Object.freeze({
    label: 'Powder Chaser',
    idealMinTemp: -12,
    idealMaxTemp: -3,
    ...EXPERT_SAFETY,
    noGoWind: 55,
    comfortWind: 25,
    cautionGust: 70,
    noGoGust: 90,
    warmSpanC: 10,
    match: match(
      { snow: 0.45, wind: 0.15, temp: 0.1, vis: 0.1, rain: 0.1, gust: 0.1 },
      { freshShare: 0.8, freshK: 15 },
    ),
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
 * Hybrid status (README "Rule order"): a NO-GO safety trigger or bare ground vetoes; missing core data gives
 * CAUTION; otherwise the Match Score decides, and a CAUTION trigger caps GO at CAUTION.
 * The displayed `score` is the raw Match Score capped to its status (`SCORE_CAPS`).
 * `confidence` is 'full', 'partial' (a core or optional value was missing) or 'none' (no data).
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
      confidence: 'none',
      reasons: [reason('NO_DATA', 'data', 'info', 'No forecast data for this date.')],
      alerts: [],
    };
  }

  const {
    temperatureC: t,
    feelsLikeC: feels,
    snowfallCm: snow,
    freshSnowCm,
    snowDepthCm: depth,
    windKmh: wind,
    gustKmh: gust,
    visibilityM: vis,
    rainMmH: rain,
  } = conditions;
  const noGo = [];
  const caution = [];
  const alerts = [];

  // 1. NO-GO vetoes – each safety veto raises a danger alert (Invariant 2).
  if (isNum(wind) && wind > p.noGoWind) {
    const msg = `Wind ${fmt(wind)} km/h is above the ${fmt(p.noGoWind)} km/h limit`;
    noGo.push(reason('WIND_EXTREME', 'wind', 'no-go', msg));
    alerts.push(alert('WIND_EXTREME', 'danger', 'Storm-force wind', msg));
  }
  if (isNum(gust) && gust > p.noGoGust) {
    const msg = `Gusts ${fmt(gust)} km/h are above the ${fmt(p.noGoGust)} km/h lift-closure limit`;
    noGo.push(reason('GUST_EXTREME', 'gust', 'no-go', msg));
    alerts.push(alert('GUST_EXTREME', 'danger', 'Lift-closing gusts', msg));
  }
  // The cold veto stays on AIR temperature: feels-like already folds in wind, which has its own veto.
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
  // Bare ground is not a safety hazard, so it deliberately raises no alert.
  if (isNum(depth) && depth < p.bareBaseCm) {
    const msg = `Snow depth ${fmt(depth)} cm is below ${fmt(p.bareBaseCm)} cm – bare ground, not skiable`;
    noGo.push(reason('BASE_BARE', 'snow', 'no-go', msg));
  }

  // 2. CAUTION caps.
  if (isNum(wind) && wind >= p.cautionWind && wind <= p.noGoWind) {
    caution.push(
      reason(
        'WIND_STRONG',
        'wind',
        'caution',
        `Wind ${fmt(wind)} km/h is between ${fmt(p.cautionWind)} and ${fmt(p.noGoWind)} km/h`,
      ),
    );
  }
  if (isNum(gust) && gust >= p.cautionGust && gust <= p.noGoGust) {
    caution.push(
      reason(
        'GUST_STRONG',
        'gust',
        'caution',
        `Gusts ${fmt(gust)} km/h may close exposed lifts (from ${fmt(p.cautionGust)} km/h)`,
      ),
    );
  }
  if (isNum(rain) && rain >= p.lightRain && rain < p.heavyRain) {
    caution.push(
      reason('RAIN_LIGHT', 'rain', 'caution', `Light rain ${fmt(rain)} mm/h (from ${fmt(p.lightRain)} mm/h)`),
    );
  }
  if (isNum(vis) && vis < p.lowVisibility) {
    caution.push(
      reason(
        'VISIBILITY_LOW',
        'visibility',
        'caution',
        `Visibility ${Math.round(vis)} m is below ${p.lowVisibility} m`,
      ),
    );
  }
  if (isNum(depth) && depth >= p.bareBaseCm && depth < p.thinBaseCm) {
    caution.push(
      reason('BASE_THIN', 'snow', 'caution', `Snow base ${fmt(depth)} cm is thin (below ${fmt(p.thinBaseCm)} cm)`),
    );
  }

  // Snow-related alerts on top of the status (they read the 24 h snowfall).
  if (isNum(snow) && snow >= p.avalancheSnow) {
    alerts.push(
      alert(
        'AVALANCHE_RISK',
        'warning',
        'Heavy fresh snow – avalanche risk',
        `${fmt(snow)} cm of fresh snow in 24 h (from ${p.avalancheSnow} cm)`,
      ),
    );
  }
  if (isNum(snow) && snow >= p.blizzardSnow && isNum(wind) && wind >= p.cautionWind) {
    alerts.push(
      alert('BLIZZARD_RISK', 'danger', 'Blizzard risk', `${fmt(snow)} cm of snow with wind ${fmt(wind)} km/h`),
    );
  }

  const missing = [];
  if (!isNum(t)) missing.push('temperature');
  if (!isNum(snow)) missing.push('snowfall');
  if (!isNum(wind)) missing.push('wind');

  const optionalMissing = [];
  if (!isNum(vis)) optionalMissing.push('visibility');
  if (!isNum(rain)) optionalMissing.push('rain');
  if (!isNum(gust)) optionalMissing.push('gusts');
  if (!isNum(depth)) optionalMissing.push('snow depth');
  if (!isNum(feels)) optionalMissing.push('feels-like temperature');
  const confidence = optionalMissing.length || missing.length ? 'partial' : 'full';

  const raw = matchScore(conditions, p);
  const result = (status, reasons) => {
    const all = optionalMissing.length
      ? [
          ...reasons,
          reason(
            'PARTIAL_DATA',
            'data',
            'info',
            `Partial data: no forecast for ${optionalMissing.join(', ')}; visibility, rain and gusts score neutral, snow depth falls back to fresh snow only and feels-like to air temperature`,
          ),
        ]
      : reasons;
    return { status, level, score: clampScoreToStatus(raw, status), rawScore: raw, confidence, reasons: all, alerts };
  };

  // 3. A NO-GO veto always wins.
  if (noGo.length) return result(STATUS.NO_GO, [...noGo, ...caution]);

  // Explanatory reasons (they no longer gate GO; the score does).
  const notIdeal = [];
  const good = [];
  const tf = isNum(feels) ? feels : t;
  const tempLabel = isNum(feels) ? 'Feels like' : 'Temperature';
  if (isNum(t)) {
    if (tf >= p.idealMinTemp && tf <= p.idealMaxTemp)
      good.push(
        reason(
          'TEMP_GOOD',
          'temperature',
          'go',
          `${tempLabel} ${fmt(tf)} °C is within ${fmt(p.idealMinTemp)} … ${fmt(p.idealMaxTemp)} °C`,
        ),
      );
    else
      notIdeal.push(
        reason(
          'NOT_IDEAL',
          'temperature',
          'caution',
          `${tempLabel} ${fmt(tf)} °C is outside the ideal ${fmt(p.idealMinTemp)} … ${fmt(p.idealMaxTemp)} °C`,
        ),
      );
  }

  if (isNum(snow)) {
    const fresh = isNum(freshSnowCm) ? freshSnowCm : snow;
    const label = isNum(freshSnowCm) ? `Fresh snow ${fmt(fresh)} cm (3-day weighted)` : `Fresh snow ${fmt(fresh)} cm`;
    if (fresh > p.goMinSnow) good.push(reason('SNOW_FRESH', 'snow', 'go', `${label} is above ${fmt(p.goMinSnow)} cm`));
    else notIdeal.push(reason('NOT_IDEAL', 'snow', 'caution', `${label} is not above ${fmt(p.goMinSnow)} cm`));
  }
  if (isNum(depth) && depth >= p.solidBaseCm)
    good.push(reason('SNOW_BASE', 'snow', 'go', `Snow base ${fmt(depth)} cm`));

  if (isNum(wind) && wind < p.cautionWind)
    good.push(reason('WIND_CALM', 'wind', 'go', `Wind ${fmt(wind)} km/h is below ${fmt(p.cautionWind)} km/h`));

  // 4. Without the core values the score is unreliable → CAUTION.
  if (missing.length) {
    const incomplete = reason(
      'INCOMPLETE_DATA',
      'data',
      'info',
      `Forecast data missing for ${missing.join(', ')}; GO cannot be confirmed`,
    );
    return result(STATUS.CAUTION, [...caution, ...notIdeal, incomplete]);
  }

  // 5. The score decides; a CAUTION trigger caps GO at CAUTION (it never lifts a NO-GO-by-score).
  const scoreStatus = statusFromScore(raw);
  if (scoreStatus === STATUS.NO_GO) {
    const notWorth = reason(
      'NOT_WORTH_IT',
      'score',
      'no-go',
      `Match Score ${raw} is below ${SCORE_THRESHOLDS.CAUTION} – not worth the trip`,
    );
    return result(STATUS.NO_GO, [notWorth, ...caution, ...notIdeal]);
  }
  if (scoreStatus === STATUS.CAUTION || caution.length) {
    const reasons = [...caution, ...notIdeal];
    if (reasons.length === 0)
      reasons.push(reason('SCORE_MODEST', 'score', 'caution', `Match Score ${raw} is below ${SCORE_THRESHOLDS.GO}`));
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
