import { FEW_RESORTS, NEAREST_KEPT, RESORT_LIMIT, SEARCH_RADII_M } from '../config.js';
import { haversineKm } from './geo.js';
import { dedupeResorts, pickResorts } from './osm.js';
import { countLabel } from './resortFacts.js';

/** The radii a user can choose, in km, ascending. */
export const RADIUS_STEPS_KM = Object.freeze(SEARCH_RADII_M.map((m) => m / 1000));

/** The radius step written exactly as `raw` (string or number), or null. */
export function readRadius(raw) {
  return RADIUS_STEPS_KM.find((km) => raw === km || raw === String(km)) ?? null;
}

/**
 * Per radius step: how many distinct resorts of `hits` lie within it (`found`), how many the list would show
 * (`shown`) and which ones (`listKey`, equal for equal lists).
 */
export function radiusSteps(hits, origin, limit = RESORT_LIMIT) {
  return RADIUS_STEPS_KM.map((radiusKm) => {
    const unique = dedupeResorts(
      hits.filter((hit) => haversineKm(origin, hit) <= radiusKm),
      origin,
    );
    const listKey = pickResorts(unique, { limit })
      .map((resort) => resort.id)
      .join(',');
    return { radiusKm, found: unique.length, shown: Math.min(unique.length, limit), listKey };
  });
}

const kmLabel = (radiusKm) => `${radiusKm} km`;
const resortCount = (n) => countLabel(n, 'resort', 'resorts');

const currentStep = ({ radiusKm, steps }) => steps.find((s) => s.radiusKm === radiusKm);

function widerButton(coverage) {
  const current = currentStep(coverage);
  const wider = coverage.steps.find(
    (s) => s.radiusKm > coverage.radiusKm && (s.found === null || s.found > current.found),
  );
  if (!wider) return null;
  const count = wider.shown === null ? '' : ` (${resortCount(wider.shown)})`;
  return { radiusKm: wider.radiusKm, label: `Search within ${kmLabel(wider.radiusKm)}${count}` };
}

function fewResortsHint(coverage, rowCount) {
  if (rowCount === 0 || rowCount >= FEW_RESORTS) return null;
  return {
    text: `Only ${resortCount(rowCount)} within ${kmLabel(coverage.radiusKm)}.`,
    button: widerButton(coverage),
  };
}

function cappedCountText(coverage, rowCount) {
  const { found } = currentStep(coverage);
  if (found === null || found <= rowCount) return null;
  const km = kmLabel(coverage.radiusKm);
  if (coverage.source !== 'openskimap') return `Showing the nearest ${rowCount} of ${found} within ${km}.`;
  return `Showing the ${NEAREST_KEPT} nearest and the ${rowCount - NEAREST_KEPT} largest of ${found} resorts within ${km}.`;
}

function disabledReason(step, current) {
  if (step.found === 0) return 'No resorts within this radius';
  if (step !== current && step.listKey !== null && step.listKey === current.listKey)
    return `Same resorts as within ${kmLabel(current.radiusKm)}`;
  return null;
}

/** What the radius control shows for a coverage; a step's null counts and list key mean "unknown". */
export function radiusView(coverage, { requestedKm, loading, rowCount }) {
  if (!coverage) return { hidden: true, pressedKm: null, steps: [], hint: null, countText: null };
  const pressedKm = loading ? (requestedKm ?? coverage.radiusKm) : coverage.radiusKm;
  const current = currentStep(coverage);
  const steps = coverage.steps.map((step) => {
    const pressed = step.radiusKm === pressedKm;
    const reason = pressed ? null : disabledReason(step, current);
    return { radiusKm: step.radiusKm, pressed, disabled: reason !== null, reason, label: kmLabel(step.radiusKm) };
  });
  return {
    hidden: false,
    pressedKm,
    steps,
    hint: loading ? null : fewResortsHint(coverage, rowCount),
    countText: loading ? null : cappedCountText(coverage, rowCount),
  };
}
