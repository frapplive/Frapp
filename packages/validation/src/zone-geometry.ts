/**
 * Whether a point is inside a zone's outline: the check the API runs on every
 * event check-in with a zone (`apps/api/src/domain/utils/geofence.ts`).
 */

export type OutlinePoint = { lat: number; lng: number };

/**
 * Ray-casting point-in-polygon. The closing edge is implicit, so an outline
 * does not repeat its first corner. Fewer than three corners holds nothing:
 * a malformed zone stays closed rather than open.
 */
export function pointInPolygon(
  lat: number,
  lng: number,
  polygon: readonly OutlinePoint[],
): boolean {
  if (!polygon || polygon.length < 3) return false;

  let inside = false;
  const n = polygon.length;

  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = polygon[i]!.lng;
    const yi = polygon[i]!.lat;
    const xj = polygon[j]!.lng;
    const yj = polygon[j]!.lat;

    const intersect =
      yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi;

    if (intersect) inside = !inside;
  }

  return inside;
}

/**
 * Whether a stored outline is a usable polygon: an array of at least three
 * corners with finite coordinates. Anything else is malformed, and callers
 * treat it as a hard failure rather than as "no zone".
 */
export function isValidZoneOutline(zone: unknown): zone is OutlinePoint[] {
  return (
    Array.isArray(zone) &&
    zone.length >= 3 &&
    zone.every(
      (point): point is OutlinePoint =>
        !!point &&
        typeof point === "object" &&
        Number.isFinite((point as OutlinePoint).lat) &&
        Number.isFinite((point as OutlinePoint).lng),
    )
  );
}

const EARTH_RADIUS_M = 6_371_008.8;
const toRad = (deg: number) => (deg * Math.PI) / 180;

/** Great-circle distance between two points, in meters. */
export function distanceMeters(a: OutlinePoint, b: OutlinePoint): number {
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}
