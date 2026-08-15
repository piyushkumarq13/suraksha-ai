// Shared geo helpers. No geo extension in Turso, so all distance math is client-side JS.

const EARTH_RADIUS_KM = 6371;

/**
 * Haversine great-circle distance between two lat/lng points in kilometres.
 */
export function haversineKm(lat1, lng1, lat2, lng2) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(a));
}

/**
 * Cheap lat/lng bounding box pre-filter for radius queries (used before the
 * exact haversine pass to keep the query small). Returns SQL-ready boundaries.
 */
export function boundingBox(lat, lng, radiusKm) {
  const latDelta = radiusKm / 110.574; // 1 deg lat ~ 111 km
  const lngDelta = radiusKm / (111.32 * Math.cos((lat * Math.PI) / 180));
  return {
    minLat: lat - latDelta,
    maxLat: lat + latDelta,
    minLng: lng - lngDelta,
    maxLng: lng + lngDelta,
  };
}