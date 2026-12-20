import { Inject, Injectable } from '@nestjs/common';
import { SUPABASE_CLIENT } from '../supabase.provider';
import type { FrappSupabaseClient, TablesInsert } from '../database.types';
import type { IChatMuteRepository } from '#domain/repositories/chat-mute.repository.interface';
import type { ChatMute } from '#domain/entities/chat-mute.entity';
import { SupabaseQueryError } from '../supabase-query-error';

/** Postgres' unique-violation code: the mute is already there. */
const UNIQUE_VIOLATION = '23505';

/**
 * Chat mutes (#6334, `spec/behavior/chat/README.md` § Mutes). Every query
 * filters on `chapter_id` beside the row's keys, so a channel or member id
 * from another chapter matches nothing. A null `channel_id` is the mute on
 * every channel.
 *
 * The table enables RLS with no policy and the API reaches it with the
 * service role: who is muted where is served by the API only to the member
 * and to the moderators who can mute them.
 */
@Injectable()
export class SupabaseChatMuteRepository implements IChatMuteRepository {
  constructor(
    @Inject(SUPABASE_CLIENT)
    private readonly supabase: FrappSupabaseClient,
  ) {}

  async findApplying(
    chapterId: string,
    channelId: string,
    memberId: string,
  ): Promise<ChatMute | null> {
    const { data, error } = await this.supabase
      .from('chat_mutes')
      .select('*')
      .eq('chapter_id', chapterId)
      .eq('member_id', memberId)
      .or(`channel_id.eq.${channelId},channel_id.is.null`)
      .limit(1);
    if (error) throw new SupabaseQueryError(error);
    return data?.[0] ?? null;
  }

  async listForMember(
    chapterId: string,
    memberId: string,
  ): Promise<ChatMute[]> {
    const { data, error } = await this.supabase
      .from('chat_mutes')
      .select('*')
      .eq('chapter_id', chapterId)
      .eq('member_id', memberId)
      .order('created_at', { ascending: true });
    if (error) throw new SupabaseQueryError(error);
    return data ?? [];
  }

  /**
   * An insert, which the partial unique indexes refuse when the mute is
   * already there; only one of two racing requests gets the row back as
   * created. The other, or a repeat, then updates the reason and the officer,
   * and `created_at` keeps the first mute's time.
   */
  async upsert(input: {
    chapterId: string;
    channelId: string | null;
    memberId: string;
    reason: string | null;
    mutedBy: string;
  }): Promise<{ mute: ChatMute; created: boolean }> {
    // Twice at most: an unmute that lands between a refused insert and the
    // update leaves nothing to update, and the second insert then makes it.
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const inserted = await this.insert(input);
      if (inserted) return { mute: inserted, created: true };
      const updated = await this.update(input);
      if (updated) return { mute: updated, created: false };
    }
    throw new Error(
      `chat mute for member ${input.memberId} kept changing under the write`,
    );
  }

  /** The new row, or `null` when the mute is already there. */
  private async insert(input: {
    chapterId: string;
    channelId: string | null;
    memberId: string;
    reason: string | null;
    mutedBy: string;
  }): Promise<ChatMute | null> {
    const payload: TablesInsert<'chat_mutes'> = {
      chapter_id: input.chapterId,
      channel_id: input.channelId,
      member_id: input.memberId,
      reason: input.reason,
      muted_by: input.mutedBy,
    };
    const { data, error } = await this.supabase
      .from('chat_mutes')
      .insert(payload)
      .select()
      .single();
    if (!error) return data;
    if (error.code === UNIQUE_VIOLATION) return null;
    throw new SupabaseQueryError(error);
  }

  /** The updated row, or `null` when there was none to update. */
  private async update(input: {
    chapterId: string;
    channelId: string | null;
    memberId: string;
    reason: string | null;
    mutedBy: string;
  }): Promise<ChatMute | null> {
    let update = this.supabase
      .from('chat_mutes')
      .update({ reason: input.reason, muted_by: input.mutedBy })
      .eq('chapter_id', input.chapterId)
      .eq('member_id', input.memberId);
    update =
      input.channelId === null
        ? update.is('channel_id', null)
        : update.eq('channel_id', input.channelId);
    const { data, error } = await update.select().maybeSingle();
    if (error) throw new SupabaseQueryError(error);
    return data ?? null;
  }

  async delete(
    chapterId: string,
    channelId: string | null,
    memberId: string,
  ): Promise<boolean> {
    let query = this.supabase
      .from('chat_mutes')
      .delete()
      .eq('chapter_id', chapterId)
      .eq('member_id', memberId);
    query =
      channelId === null
        ? query.is('channel_id', null)
        : query.eq('channel_id', channelId);
    const { data, error } = await query.select('id');
    if (error) throw new SupabaseQueryError(error);
    return (data ?? []).length > 0;
  }
}
