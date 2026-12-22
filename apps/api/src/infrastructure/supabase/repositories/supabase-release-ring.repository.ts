import { Inject, Injectable } from '@nestjs/common';
import { SUPABASE_CLIENT } from '../supabase.provider';
import type { FrappSupabaseClient } from '../database.types';
import { SupabaseQueryError } from '../supabase-query-error';
import type {
  ReleaseRing,
  ReleaseRingParts,
} from '#domain/entities/release-ring.entity';
import type { IReleaseRingRepository } from '#domain/repositories/release-ring.repository.interface';

/**
 * Release rings through the service role (#7336). Per person, not per
 * chapter: one device runs one build, whichever chapter is open on it.
 */
@Injectable()
export class SupabaseReleaseRingRepository implements IReleaseRingRepository {
  constructor(
    @Inject(SUPABASE_CLIENT) private readonly supabase: FrappSupabaseClient,
  ) {}

  async partsOf(userId: string): Promise<ReleaseRingParts | null> {
    const { data, error } = await this.supabase.rpc('release_ring_of', {
      p_user_id: userId,
    });
    if (error) throw new SupabaseQueryError(error);
    return data?.[0] ?? null;
  }

  async setOwn(
    userId: string,
    ring: ReleaseRing | null,
    setBy: string,
  ): Promise<void> {
    const rows = this.supabase.from('user_release_rings');
    const { error } = ring
      ? await rows.upsert({
          user_id: userId,
          ring,
          set_by: setBy,
          set_at: new Date().toISOString(),
        })
      : await rows.delete().eq('user_id', userId);
    if (error) throw new SupabaseQueryError(error);
  }
}
