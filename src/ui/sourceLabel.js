// Data-source pill in the header: where the resort list came from.

import { countLabel } from '../lib/resortFacts.js';

const LABELS = {
  openskimap: { name: 'OpenSkiMap', title: 'Resorts from OpenSkiMap (data: OpenStreetMap contributors, ODbL)' },
  overpass: { name: 'Live OSM', title: 'Resorts from OpenStreetMap via the Overpass API' },
};

/** `{ text, title }` for a resort source, or null when nothing is loaded (unknown source or no resorts). */
export function sourceLabel(source, count) {
  if (!(count > 0)) return null;
  const label = Object.hasOwn(LABELS, source ?? '') ? LABELS[source] : null;
  if (!label) return null;
  return { text: `${label.name} · ${countLabel(count, 'resort', 'resorts')}`, title: label.title };
}

const BASE = 'inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1 text-xs font-semibold ring-1';
const ICE = 'bg-ice-100 text-navy-900 ring-ice-200';
const TONE = {
  openskimap: ICE,
  overpass: ICE,
};

/** Fill the pill element; hidden when there is no label. */
export function renderSourcePill(el, source, count) {
  const label = sourceLabel(source, count);
  el.hidden = !label;
  el.textContent = label ? label.text : '';
  el.title = label ? label.title : '';
  el.className = `${BASE} ${(label && TONE[source]) || ICE}`;
}
