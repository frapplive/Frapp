import {
  isValidZoneOutline,
  pointInPolygon as sharedPointInPolygon,
} from '@repo/validation';
import type { GeofenceCoordinate } from '../entities/geofence.entity';

/**
 * Ray-casting point-in-polygon test, for event check-in
 * (`attendance.service.ts`): whether the member stands inside the event's
 * `check_in_zone`. The code is in `@repo/validation` (`zone-geometry.ts`).
 *
 * Fewer than three points is not a degenerate polygon that should pass — it is
 * a zone that cannot contain anything, and returning `false` keeps a malformed
 * zone closed rather than open.
 */
export function pointInPolygon(
  lat: number,
  lng: number,
  polygon: GeofenceCoordinate[],
): boolean {
  return sharedPointInPolygon(lat, lng, polygon);
}

/**
 * Whether a stored zone is usable as a geofence.
 *
 * A zone is either absent (the event has no geofence) or a real polygon. Anything
 * else — a non-array, a two-point line, a member with a non-numeric coordinate —
 * is malformed, and callers must treat it as a **hard failure** rather than as
 * "no zone", or a corrupted zone silently disables the check it encodes.
 */
export function isValidZone(zone: unknown): zone is GeofenceCoordinate[] {
  return isValidZoneOutline(zone);
}
