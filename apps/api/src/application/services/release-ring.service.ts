import { Inject, Injectable } from '@nestjs/common';
import {
  RELEASE_RING_REPOSITORY,
  type IReleaseRingRepository,
} from '#domain/repositories/release-ring.repository.interface';
import type { ReleaseRing } from '#domain/entities/release-ring.entity';

/**
 * Which build of the apps a person gets (#7336,
 * `spec/behavior/release-rings.md`): their own ring when an officer set one,
 * else their chapter's, which `release_ring_of` works out.
 *
 * A wrong answer strands someone on a build, so anything that isn't exactly
 * `beta` is stable.
 */
@Injectable()
export class ReleaseRingService {
  constructor(
    @Inject(RELEASE_RING_REPOSITORY)
    private readonly rings: IReleaseRingRepository,
  ) {}

  async ringOf(userId: string): Promise<{ ring: ReleaseRing }> {
    const parts = await this.rings.partsOf(userId);
    const ring = parts?.own_ring ?? parts?.default_ring;
    return { ring: ring === 'beta' ? 'beta' : 'stable' };
  }
}
