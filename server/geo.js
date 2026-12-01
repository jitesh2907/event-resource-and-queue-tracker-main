const EARTH_RADIUS_M = 6371000;

/**
 * Haversine distance between two WGS-84 coordinates in meters.
 */
export function distanceMeters(lat1, lng1, lat2, lng2) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_M * c;
}

/**
 * Validate user coordinates against resource's geofence radius (default 40m, configured 30-50m).
 */
export function validateGeofence(resource, userLat, userLng) {
  const lat = Number(userLat);
  const lng = Number(userLng);

  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return {
      allowed: false,
      distanceMeters: null,
      radiusMeters: resource.geofence_radius_m,
      reason: 'Browser GPS coordinates required for geofenced check-in validation',
    };
  }

  const dist = distanceMeters(resource.lat, resource.lng, lat, lng);
  const rounded = Math.round(dist * 10) / 10;
  const allowed = dist <= resource.geofence_radius_m;

  return {
    allowed,
    distanceMeters: rounded,
    radiusMeters: resource.geofence_radius_m,
    reason: allowed
      ? `Inside ${resource.location_name} geofence (${rounded}m ≤ ${resource.geofence_radius_m}m)`
      : `Outside geofence: ${rounded}m away from ${resource.location_name} (max ${resource.geofence_radius_m}m allowed)`,
  };
}
