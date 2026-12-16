import { formatDayLabel } from './dates.js';
import { SKIER_PROFILES } from './decision.js';
import { hasPowderAlarm } from './matchScore.js';
import { statusLabel } from './statusLabel.js';

export const STATUS_EMOJI = Object.freeze({ GO: '🟢', CAUTION: '🟡', 'NO-GO': '🔴', UNKNOWN: '⚪' });

const VERDICT = {
  GO: 'Go for it – conditions look good for a ski day.',
  CAUTION: 'Skiable, but not ideal – check the details before you go.',
  'NO-GO': 'Better stay home – conditions are dangerous or very unpleasant.',
  UNKNOWN: 'No reliable forecast is available for this day.',
};

const TIP = {
  GO: 'Tip: start early to get first tracks on the fresh snow.',
  CAUTION: 'Tip: stick to marked runs and check the lift status before you drive up.',
  'NO-GO': 'Tip: look at the GOLDEN SKI DAY in the 7-day outlook for a better day this week.',
  UNKNOWN: 'Tip: try again later or pick another date.',
};

/** Backslash-escape characters that markdown or HTML would interpret. */
export function escapeMarkdown(text) {
  return String(text).replace(/[\\[\]*_`<>]/g, (c) => `\\${c}`);
}

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const val = (v, unit, digits = 1) => (isNum(v) ? `${Number(v.toFixed(digits))} ${unit}` : 'unknown');

const levelLabelOf = (decision) => SKIER_PROFILES[decision?.level]?.label ?? 'Intermediate';

/** "Match Score 88/100 – optimal for your Expert level", by status; null without a score. */
function scorePhrase(decision, levelLabel) {
  const score = decision?.score;
  if (!isNum(score)) return null;
  const notWorth = decision.reasons?.[0]?.code === 'NOT_WORTH_IT';
  const verdict =
    decision.status === 'GO'
      ? 'optimal for'
      : decision.status === 'CAUTION'
        ? 'workable for'
        : notWorth
          ? 'not worth the trip for'
          : 'over a safety limit for';
  return `Match Score ${score}/100 – ${verdict} your ${levelLabel} level`;
}

function roadsLine(road) {
  if (!road) return 'No road-safety data – check road reports for your route.';
  const flags = [road.blackIce ? 'HIGH RISK OF BLACK ICE' : null, road.snowChains ? 'SNOW CHAINS RECOMMENDED' : null].filter(Boolean);
  if (flags.length === 0) return 'Roads look safe, but check road reports for your route.';
  return `Roads: ${flags.join(' and ')} in the resort area – check road reports for your route.`;
}

/**
 * Deterministic local explanation in markdown. `powderAlarm` defaults to the conditions' alarm and
 * `road` (a RoadSafety) to null, so older callers keep working.
 */
export function buildMockExplanation({ resort, date, conditions, decision, powderAlarm, road = null }) {
  const status = decision?.status ?? 'UNKNOWN';
  const c = conditions ?? {};
  const name = escapeMarkdown(resort?.name ?? 'this resort');
  const levelLabel = levelLabelOf(decision);
  const powder = powderAlarm ?? hasPowderAlarm(conditions);
  const facts = [`${val(c.snowfallCm, 'cm')} fresh ${powder ? 'powder' : 'snow'}`, scorePhrase(decision, levelLabel)].filter(Boolean);
  const why = status === 'UNKNOWN' ? '**Why there is no verdict:**' : `**Why this is a ${statusLabel(status)}:**`;
  const lines = [
    `### ${STATUS_EMOJI[status] ?? '⚪'} ${statusLabel(status)} – ${name} (${formatDayLabel(date)})`,
    '',
    VERDICT[status] ?? VERDICT.UNKNOWN,
    '',
    `${why} ${facts.join('; ')}.`,
    '',
    ...(decision?.reasons ?? []).map((r) => `- ${r.message}`),
    '',
    ...(powder ? ['❄️ POWDER ALARM: more than 15 cm of fresh snow.', ''] : []),
    `**Snow:** fresh snow ${val(c.snowfallCm, 'cm')} in 24 h; snow depth ${val(c.snowDepthCm, 'cm', 0)}.`,
    '',
    `**Conditions:** temperature ${val(c.temperatureC, '°C')}, wind (2nd-highest ski hour) ${val(c.windKmh, 'km/h', 0)}, visibility (2nd-lowest) ${val(c.visibilityM, 'm', 0)}, rain (2nd-highest) ${val(c.rainMmH, 'mm/h')} (ski hours 09–16).`,
    '',
    roadsLine(road),
    '',
    `_Assessed for skier level: ${levelLabel}._`,
    '',
    TIP[status] ?? TIP.UNKNOWN,
  ];
  return lines.join('\n');
}

/** Request body for the SnowSure API. `context.weather` stays the plain day values. */
export function buildSnowSurePayload({ resort, date, conditions, decision, powderAlarm, road = null }) {
  const c = conditions ?? {};
  const pickNum = (v) => (isNum(v) ? v : null);
  return {
    question: `Is ${resort.name} worth skiing on ${date}? Explain the snow quality.`,
    context: {
      resort: { name: resort.name, lat: resort.lat, lon: resort.lon },
      date,
      weather: {
        temperatureC: pickNum(c.temperatureC),
        snowfallCm: pickNum(c.snowfallCm),
        windKmh: pickNum(c.windKmh),
        visibilityM: pickNum(c.visibilityM),
        rainMmH: pickNum(c.rainMmH),
        precipitationMm: pickNum(c.precipitationMm),
      },
      snowDepthCm: pickNum(c.snowDepthCm),
      recommendation: {
        status: decision.status,
        level: decision.level,
        reasons: decision.reasons.map((r) => r.message),
        levelLabel: levelLabelOf(decision),
        matchScore: pickNum(decision.score),
      },
      powderAlarm: powderAlarm ?? hasPowderAlarm(conditions),
      roadSafety: road ? { blackIce: Boolean(road.blackIce), snowChains: Boolean(road.snowChains) } : null,
    },
  };
}

const nonEmpty = (v) => (typeof v === 'string' && v.trim() ? v : null);

/** First non-empty string among answer, markdown, response, text, data.answer. */
export function extractAnswer(json) {
  if (!json || typeof json !== 'object') return null;
  return (
    nonEmpty(json.answer) ??
    nonEmpty(json.markdown) ??
    nonEmpty(json.response) ??
    nonEmpty(json.text) ??
    nonEmpty(json.data && typeof json.data === 'object' ? json.data.answer : null)
  );
}
