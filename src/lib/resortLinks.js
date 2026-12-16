import { fmt, isCoord } from './openSkiMap.js';

export const GOOGLE_MAPS_DIRECTIONS = 'https://www.google.com/maps/dir/?api=1';

/** The normalised `http(s)` URL of a website value, or null: no credentials, and a dotted hostname. */
export function websiteUrl(value) {
  if (typeof value !== 'string') return null;
  let url;
  try {
    url = new URL(value.trim());
  } catch {
    return null;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
  if (url.username || url.password || !url.hostname.includes('.')) return null;
  return url.href;
}

/** The first usable entry of a `websites` array, or `undefined`. */
export function firstWebsite(websites) {
  if (!Array.isArray(websites)) return undefined;
  for (const entry of websites) {
    const url = websiteUrl(entry);
    if (url) return url;
  }
  return undefined;
}

/** Google Maps directions to the resort's position (no origin: Google or the user picks it), else null. */
export function directionsUrl(resort) {
  if (!resort || typeof resort !== 'object') return null;
  const { lat, lon } = resort;
  if (!isCoord(lat, 90) || !isCoord(lon, 180)) return null;
  return `${GOOGLE_MAPS_DIRECTIONS}&destination=${encodeURIComponent(`${fmt(lat)},${fmt(lon)}`)}`;
}
