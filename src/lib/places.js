// Pure helpers for the city search: spelling variant, merge, filter, ranking and labels.
import { PLACE_SKI_NEARBY_KM } from '../config.js';
import { haversineKm } from './geo.js';

/** Two results with the same label this close are one place (e.g. a town and its heliport). */
const SAME_PLACE_KM = 10;

/** The other "St." / "St" spelling of a query, or null when it has no such word. */
export function stVariant(query) {
  const dotted = /(?<!\S)(st)\.(?=\s)/gi;
  if (dotted.test(query)) return query.replace(dotted, '$1');
  const variant = query.replace(/(?<!\S)(st)(?=\s)/gi, '$1.');
  return variant === query ? null : variant;
}

/** Comparison key: case, diacritics, punctuation and Saint/St do not matter. */
export function normalizePlaceName(s) {
  return String(s)
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .split(/[\s.,'’-]+/)
    .filter(Boolean)
    .map((token) => (token === 'saint' ? 'st' : token))
    .join(' ');
}

/** Concatenate result lists, dropping repeated ids and same-label places next to each other. */
export function mergePlaces(lists) {
  const kept = [];
  const seen = new Set();
  for (const place of lists.flat()) {
    if (place.id != null && seen.has(place.id)) continue;
    if (kept.some((k) => k.label === place.label && haversineKm(k, place) <= SAME_PLACE_KM)) continue;
    seen.add(place.id);
    kept.push(place);
  }
  return kept;
}

/** Only the places named exactly like the query; all of them when none is. */
export function sameNamePlaces(places, query) {
  const wanted = normalizePlaceName(query);
  const same = places.filter((p) => normalizePlaceName(p.name) === wanted);
  return same.length ? same : places;
}

/** Stable partition: places with a ski area within `nearbyKm` first. */
export function rankPlaces(places, areas, nearbyKm = PLACE_SKI_NEARBY_KM) {
  if (!areas?.length) return [...places];
  const near = [];
  const far = [];
  for (const place of places) {
    (areas.some((area) => haversineKm(place, area) <= nearbyKm) ? near : far).push(place);
  }
  return [...near, ...far];
}

/** `{label, lat, lon}` per place; labels that collide also carry `admin2`. */
export function distinctLabels(places) {
  return places.map((p) => {
    const collides = places.some((other) => other !== p && other.label === p.label);
    const label = collides ? [p.name, p.admin2, p.admin1, p.country].filter(Boolean).join(', ') : p.label;
    return { label, lat: p.lat, lon: p.lon };
  });
}

/** State patch for a finished search, and the place to load directly when there is exactly one. */
export function searchOutcome(query, places) {
  if (!places.length) {
    return { patch: { locationMatches: null, geocodeError: `No place found for "${query}".` }, single: null };
  }
  return {
    patch: { locationMatches: { query, places }, geocodeError: null },
    single: places.length === 1 ? places[0] : null,
  };
}
