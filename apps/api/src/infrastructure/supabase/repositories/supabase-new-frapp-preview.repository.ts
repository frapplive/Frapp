import { Inject, Injectable } from '@nestjs/common';
import { SUPABASE_CLIENT } from '../supabase.provider';
import type { FrappSupabaseClient } from '../database.types';
import { SupabaseQueryError } from '../supabase-query-error';
import type { NewFrappPreview } from '#domain/entities/new-frapp-preview.entity';
import type { INewFrappPreviewRepository } from '#domain/repositories/new-frapp-preview.repository.interface';

const SELECT = 'user_id, switched_on, added_at, switched_at';

/**
 * `new_frapp_preview` through the service role (#6443,
 * `20261201024318_new_frapp_preview.sql`). Per person, not per chapter: the
 * switch shows one account the new app in every chapter it is in, so every
 * read and write is keyed by the account.
 */
@Injectable()
export class SupabaseNewFrappPreviewRepository
  implements INewFrappPreviewRepository
{
  constructor(
    @Inject(SUPABASE_CLIENT) private readonly supabase: FrappSupabaseClient,
  ) {}

  async findByUser(userId: string): Promise<NewFrappPreview | null> {
    const { data, error } = await this.supabase
      .from('new_frapp_preview')
      .select(SELECT)
      .eq('user_id', userId)
      .maybeSingle();
    if (error) throw new SupabaseQueryError(error);
    return data ?? null;
  }

  async setSwitchedOn(
    userId: string,
    switchedOn: boolean,
  ): Promise<NewFrappPreview | null> {
    // An update, never an upsert: a write must not put an account on the
    // allowlist. No row matched means not allowed, and nothing is written.
    const { data, error } = await this.supabase
      .from('new_frapp_preview')
      .update({
        switched_on: switchedOn,
        switched_at: new Date().toISOString(),
      })
      .eq('user_id', userId)
      .select(SELECT)
      .maybeSingle();
    if (error) throw new SupabaseQueryError(error);
    return data ?? null;
  }
}
