// Pure, rule-based "Why this score?" hint for one resort and day (README "Why this score?").
// It reads the decision, the Match Score factors and the resort profile; no I/O, no AI.
import { SKIER_PROFILES, DEFAULT_LEVEL } from './decision.js';
import { matchFactors } from './matchScore.js';
import { statusLabel } from './statusLabel.js';
import { DIFFICULTY_LABELS } from './resortProfile.js';
import { liftsRunsLabel } from './resortFacts.js';
import { SAFETY_DISCLAIMER } from '../config.js';

export const HINT_TITLE = 'Why this score?';
export const HINT_NOTE = 'Based on the forecast and resort data. No AI.';

/** OpenSkiMap difficulties that suit each skier level (run-mix line only; never touches the score). */
export const LEVEL_DIFFICULTIES = Object.freeze({
  beginner: Object.freeze(['novice', 'easy']),
  intermediate: Object.freeze(['intermediate']),
  expert: Object.freeze(['advanced', 'expert', 'extreme']),
  powder: Object.freeze(['advanced', 'expert', 'freeride', 'extreme']),
});

const MAX_FACTORS = 4;
const MIN_FACTORS = 2;
const MIN_PULL = 1;
const FACTOR_ORDER = ['snow', 'wind', 'temp', 'rain', 'vis', 'gust'];
const VETO_CODES = new Set(['WIND_EXTREME', 'GUST_EXTREME', 'COLD_EXTREME', 'RAIN_HEAVY', 'BASE_BARE']);
const CAP_CODES = new Set(['WIND_STRONG', 'GUST_STRONG', 'RAIN_LIGHT', 'VISIBILITY_LOW', 'BASE_THIN']);
const AS_IS_CODES = new Set(['NOT_WORTH_IT', 'SCORE_MODEST', 'INCOMPLETE_DATA', 'NO_DATA']);
const FIT_GOOD = 0.3;
const FIT_PARTIAL = 0.1;

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isPositive = (v) => isNum(v) && v > 0;
/** Same compact format as the decision's messages: 55 → "55", 50.1 → "50.1". */
const fmt = (n) => String(Math.round(n * 10) / 10);
const grouped = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 1 });
const fmtGrouped = (n) => grouped.format(n);

const limits = () => `limits the score to ${statusLabel('CAUTION')}`;
const RULES_OUT = 'rules out the day';

function snowText(c, p) {
  const fresh = isNum(c.freshSnowCm) ? c.freshSnowCm : c.snowfallCm;
  const depth = c.snowDepthCm;
  let base = '';
  if (isNum(depth) && depth < p.bareBaseCm) base = `bare ground ${RULES_OUT} (below ${fmt(p.bareBaseCm)} cm)`;
  else if (isNum(depth) && depth < p.thinBaseCm) base = `thin base ${limits()} (below ${fmt(p.thinBaseCm)} cm)`;
  else if (isNum(depth) && depth >= p.solidBaseCm) base = `solid base (from ${fmt(p.solidBaseCm)} cm)`;
  if (!isNum(fresh)) {
    const value = `Snow base ${fmt(depth)} cm`;
    return base ? `${value} – ${base}` : value;
  }
  const label = isNum(c.freshSnowCm)
    ? `Fresh snow ${fmt(fresh)} cm (3-day weighted)`
    : `Fresh snow ${fmt(fresh)} cm in 24 h`;
  const value = isNum(depth) ? `${label}, base ${fmt(depth)} cm` : label;
  const verdict =
    fresh > p.goMinSnow ? `good (more than ${fmt(p.goMinSnow)} cm)` : `little (${fmt(p.goMinSnow)} cm or less)`;
  return `${value} – ${verdict}${base ? `; ${base}` : ''}`;
}

function windText(wind, p) {
  let verdict;
  if (wind > p.noGoWind) verdict = `${RULES_OUT} (above ${fmt(p.noGoWind)} km/h)`;
  else if (wind >= p.cautionWind) verdict = `${limits()} (from ${fmt(p.cautionWind)} km/h)`;
  else if (wind <= p.comfortWind) verdict = `calm (up to ${fmt(p.comfortWind)} km/h)`;
  else verdict = `breezy (calm up to ${fmt(p.comfortWind)} km/h)`;
  return `Wind up to ${fmt(wind)} km/h – ${verdict}`;
}

function tempText(c, p) {
  const { temperatureC: t, feelsLikeC: feels } = c;
  const tf = isNum(feels) ? feels : t;
  const value = `${isNum(feels) ? 'Feels like' : 'Temperature'} ${fmt(tf)} °C`;
  const range = `${fmt(p.idealMinTemp)} … ${fmt(p.idealMaxTemp)} °C`;
  let verdict;
  if (isNum(t) && t < p.noGoCold) verdict = `${RULES_OUT} (below ${fmt(p.noGoCold)} °C)`;
  else if (tf >= p.idealMinTemp && tf <= p.idealMaxTemp) verdict = `ideal (${range})`;
  else verdict = `outside the ideal ${range}`;
  return `${value} – ${verdict}`;
}

function rainText(rain, p) {
  let verdict;
  if (rain >= p.heavyRain) verdict = `${RULES_OUT} (from ${fmt(p.heavyRain)} mm/h)`;
  else if (rain >= p.lightRain) verdict = `${limits()} (from ${fmt(p.lightRain)} mm/h)`;
  else verdict = `dry (below ${fmt(p.lightRain)} mm/h)`;
  return `Rain ${fmt(rain)} mm/h – ${verdict}`;
}

function visText(vis, p) {
  const verdict =
    vis < p.lowVisibility ? `${limits()} (below ${p.lowVisibility} m)` : `clear (${p.lowVisibility} m or more)`;
  return `Visibility ${Math.round(vis)} m – ${verdict}`;
}

function gustText(gust, p) {
  let verdict;
  if (gust > p.noGoGust) verdict = `${RULES_OUT} (above ${fmt(p.noGoGust)} km/h)`;
  else if (gust >= p.cautionGust) verdict = `${limits()} (from ${fmt(p.cautionGust)} km/h)`;
  else verdict = `fine (below ${fmt(p.cautionGust)} km/h)`;
  return `Gusts up to ${fmt(gust)} km/h – ${verdict}`;
}

const FACTOR_TEXT = {
  snow: (c, p) => snowText(c, p),
  wind: (c, p) => windText(c.windKmh, p),
  temp: (c, p) => tempText(c, p),
  rain: (c, p) => rainText(c.rainMmH, p),
  vis: (c, p) => visText(c.visibilityM, p),
  gust: (c, p) => gustText(c.gustKmh, p),
};

/** The 2–4 known factors that moved the Match Score most, by weighted distance from neutral. */
function factorLines(conditions, p) {
  const factors = matchFactors(conditions, p);
  if (!factors || !factors.parts.length) return [];
  const ranked = factors.parts
    .filter((part) => part.known)
    .map((part) => ({ key: part.key, pull: (100 * part.weight * (part.factor - 0.5)) / factors.totalWeight }))
    .sort((a, b) => Math.abs(b.pull) - Math.abs(a.pull) || FACTOR_ORDER.indexOf(a.key) - FACTOR_ORDER.indexOf(b.key))
    .slice(0, MAX_FACTORS);
  const strong = ranked.filter((f) => Math.abs(f.pull) >= MIN_PULL).length;
  return ranked
    .slice(0, Math.max(strong, Math.min(MIN_FACTORS, ranked.length)))
    .map(({ key, pull }) => ({ key, pull: Math.round(pull * 10) / 10, text: FACTOR_TEXT[key](conditions, p) }));
}

function holdBackLines(decision) {
  const out = [];
  for (const { code, message } of decision?.reasons ?? []) {
    if (VETO_CODES.has(code)) out.push({ code, text: `${message} – ${RULES_OUT} (${statusLabel('NO-GO')})` });
    else if (CAP_CODES.has(code)) out.push({ code, text: `${message} – ${limits()}` });
    else if (AS_IS_CODES.has(code)) out.push({ code, text: message });
  }
  const { rawScore, score, status } = decision ?? {};
  if (isNum(rawScore) && isNum(score) && rawScore > score) {
    out.push({
      code: 'SCORE_CAPPED',
      text: `Match Score ${rawScore} is capped at ${score} while the status is ${statusLabel(status)}`,
    });
  }
  return out;
}

function safetyLines(decision, road) {
  const rank = (level) => (level === 'danger' ? 0 : 1);
  return [...(decision?.alerts ?? []), ...(road?.alerts ?? [])]
    .map(({ code, level, title, message }) => ({ code, level, text: `${title}: ${message}` }))
    .sort((a, b) => rank(a.level) - rank(b.level));
}

function positiveTotal(map) {
  if (!map || typeof map !== 'object') return 0;
  return Object.values(map).reduce((sum, v) => (isPositive(v) ? sum + v : sum), 0);
}

function runMixLine(profile, levelKey, levelLabel) {
  const byKm = positiveTotal(profile.runsKm) > 0;
  const map = byKm ? profile.runsKm : profile.runs;
  const total = positiveTotal(map);
  if (total <= 0) return null;
  const difficulties = LEVEL_DIFFICULTIES[levelKey];
  const share = difficulties.reduce((sum, d) => (isPositive(map[d]) ? sum + map[d] : sum), 0) / total;
  const words = difficulties.map((d) => DIFFICULTY_LABELS[d]).join(' or ');
  let fit;
  if (share >= FIT_GOOD) fit = `a good fit for ${levelLabel}`;
  else if (share >= FIT_PARTIAL) fit = `a partial fit for ${levelLabel}`;
  else fit = `little for ${levelLabel}`;
  return `${Math.round(share * 100)} % of ${byKm ? 'the run km' : 'the runs'} are ${words} – ${fit}`;
}

function contextLines(resort, profile, levelKey, levelLabel) {
  const lines = [];
  const min = profile?.minElevationM;
  const max = profile?.maxElevationM;
  if (Number.isFinite(min) && Number.isFinite(max) && max >= min) {
    lines.push(`Elevation ${fmtGrouped(min)}–${fmtGrouped(max)} m (${fmtGrouped(max - min)} m vertical)`);
  }
  const km = positiveTotal(profile?.runsKm);
  const size = [liftsRunsLabel(resort), km > 0 ? `${fmtGrouped(km)} km of runs` : null].filter(Boolean);
  if (size.length) lines.push(`Size: ${size.join(' · ')}`);
  const mix = profile ? runMixLine(profile, levelKey, levelLabel) : null;
  if (mix) lines.push(mix);
  return lines;
}

/**
 * "Why this score?" content for one resort: verdict, safety alerts (danger first), the factors
 * that moved the Match Score most, what holds it back, resort context, closing line and note.
 * `profile` is the profile data object or null; `decision` null is treated as UNKNOWN.
 */
export function buildScoreHint({ resort, profile, conditions, decision, level, road }) {
  const wanted = level ?? decision?.level ?? DEFAULT_LEVEL;
  const levelKey = SKIER_PROFILES[wanted] ? wanted : DEFAULT_LEVEL;
  const p = SKIER_PROFILES[levelKey];
  const status = decision?.status ?? 'UNKNOWN';
  const label = statusLabel(status);
  const score = isNum(decision?.score) ? decision.score : null;
  const known = status !== 'UNKNOWN' && score !== null;
  const text = known ? `${label} · ${score}/100 for ${p.label}` : `${label} · no score for ${p.label} (no forecast)`;

  return {
    title: HINT_TITLE,
    resortName: resort?.name ?? '',
    verdict: { status, label, score, levelLabel: p.label, text },
    safety: safetyLines(decision, road),
    factors: known && conditions ? factorLines(conditions, p) : [],
    holdBack: holdBackLines(decision),
    context: contextLines(resort, profile, levelKey, p.label),
    closing: SAFETY_DISCLAIMER,
    note: HINT_NOTE,
  };
}
