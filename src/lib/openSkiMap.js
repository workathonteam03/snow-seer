export const OPENSKIMAP_ORIGIN = 'https://openskimap.org';
export const OPENSKIMAP_ZOOM = 13;

export const fmt = (x) => {
  const n = Number(x.toFixed(5));
  return String(n === 0 ? 0 : n);
};
export const isCoord = (v, max) => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= max;

/** openskimap.org URL for a resort: `?obj=<id>` for OpenSkiMap areas, a `#zoom/lat/lon` position otherwise, else null. */
export function openSkiMapUrl(resort) {
  if (!resort || typeof resort !== 'object') return null;
  const { id, source, lat, lon } = resort;
  if (source === 'openskimap' && typeof id === 'string' && id.trim() !== '' && !id.startsWith('osm-')) {
    return `${OPENSKIMAP_ORIGIN}/?obj=${encodeURIComponent(id)}`;
  }
  if (isCoord(lat, 90) && isCoord(lon, 180)) return `${OPENSKIMAP_ORIGIN}/#${OPENSKIMAP_ZOOM}/${fmt(lat)}/${fmt(lon)}`;
  return null;
}
