import type { ReleaseRingParts } from '../entities/release-ring.entity';

export const RELEASE_RING_REPOSITORY = 'RELEASE_RING_REPOSITORY';

/** Release rings (#7336, `spec/behavior/release-rings.md`). */
export interface IReleaseRingRepository {
  /** One person's own ring and the ring they get without one, in one trip. */
  partsOf(userId: string): Promise<ReleaseRingParts | null>;
}
