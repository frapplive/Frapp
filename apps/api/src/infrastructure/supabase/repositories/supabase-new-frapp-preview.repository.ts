import { Inject, Injectable } from '@nestjs/common';
import { SUPABASE_CLIENT } from '../supabase.provider';
import type { FrappSupabaseClient } from '../database.types';
import { SupabaseQueryError } from '../supabase-query-error';
import type { NewFrappPreview } from '#domain/entities/new-frapp-preview.entity';
import type { INewFrappPreviewRepository } from '#domain/repositories/new-frapp-preview.repository.interface';
import { readOnceShared } from '../request-reads';
import { sharedReadKeys } from '../shared-read-keys';

const SELECT =
  'user_id, switched_on, added_at, switched_at, notice_seen_at, new_look, new_look_at, announcement_seen_at';

/**
 * `new_frapp_preview` through the service role (#6443,
 * `20261201024318_new_frapp_preview.sql`). Per person, not per chapter: the
 * switch shows one account the new app in every chapter it is in, so every
 * read and write is keyed by the account.
 */
@Injectable()
export class SupabaseNewFrappPreviewRepository implements INewFrappPreviewRepository {
  constructor(
    @Inject(SUPABASE_CLIENT) private readonly supabase: FrappSupabaseClient,
  ) {}

  findByUser(userId: string): Promise<NewFrappPreview | null> {
    return readOnceShared(sharedReadKeys.newFrappPreview(userId), async () => {
      const { data, error } = await this.supabase
        .from('new_frapp_preview')
        .select(SELECT)
        .eq('user_id', userId)
        .maybeSingle();
      if (error) throw new SupabaseQueryError(error);
      return data ?? null;
    });
  }

  async setLook(
    userId: string,
    look: { switched_on?: boolean; new_look?: boolean },
  ): Promise<NewFrappPreview> {
    // An upsert since 2026-12-10 (#6443): every signed-in account may preview
    // the new Frapp, so the first press adds the account's row. `added_at`
    // keeps its default on insert and is never overwritten after. Only the
    // columns given go in, each with its own time, so the other keeps when
    // it last changed (#8023).
    const now = new Date().toISOString();
    const { data, error } = await this.supabase
      .from('new_frapp_preview')
      .upsert(
        {
          user_id: userId,
          ...(look.switched_on === undefined
            ? {}
            : { switched_on: look.switched_on, switched_at: now }),
          ...(look.new_look === undefined
            ? {}
            : { new_look: look.new_look, new_look_at: now }),
        },
        { onConflict: 'user_id' },
      )
      .select(SELECT)
      .single();
    if (error) throw new SupabaseQueryError(error);
    return data;
  }

  async markNoticeSeen(userId: string): Promise<NewFrappPreview> {
    // Only the two columns go in the upsert, so an existing row keeps its
    // switch; a row added here (the notice closed before the switch's write
    // landed) starts off, as every new row does. The service writes only
    // while it is unset, so the first close's time stays.
    const { data, error } = await this.supabase
      .from('new_frapp_preview')
      .upsert(
        { user_id: userId, notice_seen_at: new Date().toISOString() },
        { onConflict: 'user_id' },
      )
      .select(SELECT)
      .single();
    if (error) throw new SupabaseQueryError(error);
    return data;
  }

  async markAnnouncementSeen(userId: string): Promise<NewFrappPreview> {
    // As `markNoticeSeen`: only the two columns go in, so an existing row
    // keeps its look, and the service writes only while it is unset.
    const { data, error } = await this.supabase
      .from('new_frapp_preview')
      .upsert(
        { user_id: userId, announcement_seen_at: new Date().toISOString() },
        { onConflict: 'user_id' },
      )
      .select(SELECT)
      .single();
    if (error) throw new SupabaseQueryError(error);
    return data;
  }
}
