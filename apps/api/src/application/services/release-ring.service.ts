import { Inject, Injectable } from '@nestjs/common';
import {
  RELEASE_RING_REPOSITORY,
  type IReleaseRingRepository,
} from '#domain/repositories/release-ring.repository.interface';
import type { ReleaseRing } from '#domain/entities/release-ring.entity';

const asRing = (ring: string | null | undefined): ReleaseRing =>
  ring === 'beta' ? 'beta' : 'stable';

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
    return { ring: asRing(parts?.own_ring ?? parts?.default_ring) };
  }

  /**
   * Put one person on `ring`. When that is what they get anyway, a ring of
   * their own goes instead, so they follow their chapter again.
   */
  async setRingOf(
    userId: string,
    ring: ReleaseRing,
    setBy: string,
  ): Promise<void> {
    const parts = await this.rings.partsOf(userId);
    const own = ring === asRing(parts?.default_ring) ? null : ring;
    await this.rings.setOwn(userId, own, setBy);
  }
}
