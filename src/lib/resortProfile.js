import { fmtDistance } from '../ui/dom.js';

/** OpenSkiMap difficulty → label. Key order is the easiest-first display order. */
export const DIFFICULTY_LABELS = Object.freeze({
  novice: 'beginner',
  easy: 'easy',
  intermediate: 'intermediate',
  advanced: 'advanced',
  expert: 'expert',
  freeride: 'freeride',
  extreme: 'extreme',
  other: 'unrated',
});

const DRAG_LIFT = Object.freeze({ one: 'drag lift', other: 'drag lifts' });
const pair = (one) => Object.freeze({ one, other: `${one}s` });

/** OpenSkiMap lift type → singular/plural label. The drag-lift family shares one label object. */
export const LIFT_LABELS = Object.freeze({
  chair_lift: pair('chair lift'),
  gondola: pair('gondola'),
  cable_car: pair('cable car'),
  drag_lift: DRAG_LIFT,
  't-bar': DRAG_LIFT,
  'j-bar': DRAG_LIFT,
  platter: DRAG_LIFT,
  rope_tow: pair('rope tow'),
  magic_carpet: pair('magic carpet'),
  funicular: pair('funicular'),
  mixed_lift: pair('mixed lift'),
});

const NO_PROFILE = 'No detailed profile is available for this resort.';
const VIA_OSM = ' It was found via OpenStreetMap.';

const numberFormat = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 1 });
const fmt = (n) => numberFormat.format(n);
const isPositive = (n) => typeof n === 'number' && Number.isFinite(n) && n > 0;
const plural = (n, one, other) => (n === 1 ? one : other);

function elevationSentence({ minElevationM: min, maxElevationM: max }) {
  if (!Number.isFinite(min) || !Number.isFinite(max) || max < min) return null;
  return `Between ${fmt(min)} m and ${fmt(max)} m (${fmt(max - min)} m vertical).`;
}

/** `[label, value]` pairs of a by-difficulty map, easiest first, zeros and junk skipped. */
function byDifficulty(map) {
  if (!map || typeof map !== 'object') return [];
  const known = Object.keys(DIFFICULTY_LABELS);
  const keys = [...known.filter((k) => k in map), ...Object.keys(map).filter((k) => !known.includes(k))];
  return keys.filter((k) => isPositive(map[k])).map((k) => [DIFFICULTY_LABELS[k] ?? k.replaceAll('_', ' '), map[k]]);
}

function runsSentence({ runsKm, runs }) {
  const km = byDifficulty(runsKm);
  if (km.length > 0) {
    const total = km.reduce((sum, [, v]) => sum + v, 0);
    return `${fmt(total)} km of downhill runs: ${km.map(([label, v]) => `${fmt(v)} km ${label}`).join(', ')}.`;
  }
  const counts = byDifficulty(runs);
  if (counts.length === 0) return null;
  const total = counts.reduce((sum, [, v]) => sum + v, 0);
  return `${fmt(total)} downhill ${plural(total, 'run', 'runs')}: ${counts.map(([label, v]) => `${fmt(v)} ${label}`).join(', ')}.`;
}

function liftLabel(type) {
  return LIFT_LABELS[type] ?? pair(type.replaceAll('_', ' '));
}

function liftsSentence({ lifts }) {
  if (!lifts || typeof lifts !== 'object') return null;
  const groups = new Map();
  for (const [type, count] of Object.entries(lifts)) {
    if (!isPositive(count)) continue;
    const label = liftLabel(type);
    const key = label.one;
    groups.set(key, { label, count: (groups.get(key)?.count ?? 0) + count });
  }
  if (groups.size === 0) return null;
  const items = [...groups.values()].sort((a, b) => b.count - a.count || a.label.one.localeCompare(b.label.one));
  const total = items.reduce((sum, { count }) => sum + count, 0);
  const parts = items.map(({ label, count }) => `${fmt(count)} ${plural(count, label.one, label.other)}`);
  return `${fmt(total)} ${plural(total, 'lift', 'lifts')}: ${parts.join(', ')}.`;
}

function factsOf(resort, profile) {
  // No country here: the decision card on the same detail step already shows it.
  const facts = [];
  const region = typeof profile?.region === 'string' ? profile.region.trim() : '';
  if (region) facts.push({ label: 'Region', value: region });
  if (Number.isFinite(resort.distanceKm)) facts.push({ label: 'Distance', value: fmtDistance(resort.distanceKm) });
  if (Number.isFinite(resort.lifts)) facts.push({ label: 'Lifts', value: fmt(resort.lifts) });
  if (Number.isFinite(resort.runs)) facts.push({ label: 'Runs', value: fmt(resort.runs) });
  return facts;
}

/**
 * Plain-text description of a resort: up to three profile sentences (elevation, runs, lifts)
 * and the facts. The resort's name and its distance, lifts and runs are read from `resort`; the
 * region (English, first fact when present) comes from the profile. A missing profile, or one
 * with no usable sentence, yields the no-profile sentence.
 */
export function describeResort(resort, profile) {
  const facts = factsOf(resort ?? {}, profile);
  const sentences =
    profile && typeof profile === 'object'
      ? [elevationSentence(profile), runsSentence(profile), liftsSentence(profile)].filter(Boolean)
      : [];
  if (sentences.length > 0) return { sentences, facts, hasProfile: true };
  const fallback = resort?.source === 'osm' ? NO_PROFILE + VIA_OSM : NO_PROFILE;
  return { sentences: [fallback], facts, hasProfile: false };
}
