import { FEW_RESORTS, RESORT_LIMIT, SEARCH_RADII_M } from '../config.js';
import { rankResorts } from './osm.js';
import { countLabel } from './resortFacts.js';

/** The radii a user can choose, in km, ascending. */
export const RADIUS_STEPS_KM = Object.freeze(SEARCH_RADII_M.map((m) => m / 1000));

/** The radius step written exactly as `raw` (string or number), or null. */
export function readRadius(raw) {
  return RADIUS_STEPS_KM.find((km) => raw === km || raw === String(km)) ?? null;
}

/** Per radius step, how many distinct resorts of `hits` lie within it and how many the list would show. */
export function radiusSteps(hits, origin, limit = RESORT_LIMIT) {
  const unique = rankResorts(hits, origin, Infinity);
  return RADIUS_STEPS_KM.map((radiusKm) => {
    const found = unique.filter((r) => r.distanceKm <= radiusKm).length;
    return { radiusKm, found, shown: Math.min(found, limit) };
  });
}

const kmLabel = (radiusKm) => `${radiusKm} km`;
const resortCount = (n) => countLabel(n, 'resort', 'resorts');

function widerButton({ radiusKm, steps }, rowCount, limit) {
  if (rowCount >= limit) return null;
  const wider = steps.find((s) => s.radiusKm > radiusKm && (s.shown === null || s.shown > rowCount));
  if (!wider) return null;
  const count = wider.shown === null ? '' : ` (${resortCount(wider.shown)})`;
  return { radiusKm: wider.radiusKm, label: `Search within ${kmLabel(wider.radiusKm)}${count}` };
}

function fewResortsHint(coverage, rowCount, limit) {
  if (rowCount === 0 || rowCount >= FEW_RESORTS) return null;
  return {
    text: `Only ${resortCount(rowCount)} within ${kmLabel(coverage.radiusKm)}.`,
    button: widerButton(coverage, rowCount, limit),
  };
}

function cappedCountText({ radiusKm, steps }, rowCount) {
  const found = steps.find((s) => s.radiusKm === radiusKm)?.found ?? null;
  if (found === null || found <= rowCount) return null;
  return `Showing the nearest ${rowCount} of ${found} within ${kmLabel(radiusKm)}.`;
}

/** What the radius control shows for a coverage; a step's null counts mean "unknown". */
export function radiusView(coverage, { requestedKm, loading, rowCount, limit = RESORT_LIMIT }) {
  if (!coverage) return { hidden: true, pressedKm: null, steps: [], hint: null, countText: null };
  const pressedKm = loading ? (requestedKm ?? coverage.radiusKm) : coverage.radiusKm;
  const steps = coverage.steps.map(({ radiusKm, shown }) => {
    const pressed = radiusKm === pressedKm;
    const addsNothing = coverage.steps.some((s) => s.radiusKm < radiusKm && s.shown === limit);
    return { radiusKm, pressed, disabled: !pressed && (addsNothing || shown === 0), label: kmLabel(radiusKm) };
  });
  return {
    hidden: false,
    pressedKm,
    steps,
    hint: loading ? null : fewResortsHint(coverage, rowCount, limit),
    countText: loading ? null : cappedCountText(coverage, rowCount),
  };
}
