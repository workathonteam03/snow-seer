const EARTH_RADIUS_KM = 6371;
const toRad = (deg) => (deg * Math.PI) / 180;

function assertPoint(p, name) {
  if (!p || !Number.isFinite(p.lat) || !Number.isFinite(p.lon)) {
    throw new TypeError(`haversineKm: ${name} needs finite lat/lon`);
  }
}

/** Great-circle distance in km between two `{lat, lon}` points. */
export function haversineKm(a, b) {
  assertPoint(a, 'a');
  assertPoint(b, 'b');
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}
