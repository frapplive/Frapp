import { Inject, Injectable } from '@nestjs/common';
import { SUPABASE_CLIENT } from '../supabase.provider';
import type { FrappSupabaseClient, TablesInsert } from '../database.types';
import type { IChatChannelMuteRepository } from '#domain/repositories/chat-channel-mute.repository.interface';
import type { ChatChannelMute } from '#domain/entities/chat-channel-mute.entity';
import { SupabaseQueryError } from '../supabase-query-error';

/**
 * Chat mutes (#6334, `spec/behavior/chat/README.md` § Mutes). Every query
 * filters on `chapter_id` beside the row's keys, so a channel or member id
 * from another chapter matches nothing.
 *
 * The table enables RLS with no policy and the API reaches it with the
 * service role: a mute's reason is the member's and the moderators' business,
 * served by the API to exactly them.
 */
@Injectable()
export class SupabaseChatChannelMuteRepository implements IChatChannelMuteRepository {
  constructor(
    @Inject(SUPABASE_CLIENT)
    private readonly supabase: FrappSupabaseClient,
  ) {}

  async find(
    chapterId: string,
    channelId: string,
    memberId: string,
  ): Promise<ChatChannelMute | null> {
    const { data, error } = await this.supabase
      .from('chat_channel_mutes')
      .select('*')
      .eq('chapter_id', chapterId)
      .eq('channel_id', channelId)
      .eq('member_id', memberId)
      .maybeSingle();
    if (error) throw new SupabaseQueryError(error);
    return data ?? null;
  }

  async listForMember(
    chapterId: string,
    memberId: string,
  ): Promise<ChatChannelMute[]> {
    const { data, error } = await this.supabase
      .from('chat_channel_mutes')
      .select('*')
      .eq('chapter_id', chapterId)
      .eq('member_id', memberId)
      .order('created_at', { ascending: true });
    if (error) throw new SupabaseQueryError(error);
    return data ?? [];
  }

  /**
   * An insert that does nothing on the primary key `(channel_id, member_id)`,
   * so only one of two racing requests gets the row back as created; the
   * other, or a repeat, then updates the reason and the officer, and
   * `created_at` keeps the first mute's time.
   */
  async upsert(input: {
    chapterId: string;
    channelId: string;
    memberId: string;
    reason: string | null;
    mutedBy: string;
  }): Promise<{ mute: ChatChannelMute; created: boolean }> {
    const payload: TablesInsert<'chat_channel_mutes'> = {
      chapter_id: input.chapterId,
      channel_id: input.channelId,
      member_id: input.memberId,
      reason: input.reason,
      muted_by: input.mutedBy,
    };
    const { data: inserted, error: insertError } = await this.supabase
      .from('chat_channel_mutes')
      .upsert(payload, {
        onConflict: 'channel_id,member_id',
        ignoreDuplicates: true,
      })
      .select();
    if (insertError) throw new SupabaseQueryError(insertError);
    const created = inserted?.[0];
    if (created) return { mute: created, created: true };

    const { data, error } = await this.supabase
      .from('chat_channel_mutes')
      .update({ reason: input.reason, muted_by: input.mutedBy })
      .eq('chapter_id', input.chapterId)
      .eq('channel_id', input.channelId)
      .eq('member_id', input.memberId)
      .select()
      .single();
    if (error) throw new SupabaseQueryError(error);
    return { mute: data, created: false };
  }

  async delete(
    chapterId: string,
    channelId: string,
    memberId: string,
  ): Promise<boolean> {
    const { data, error } = await this.supabase
      .from('chat_channel_mutes')
      .delete()
      .eq('chapter_id', chapterId)
      .eq('channel_id', channelId)
      .eq('member_id', memberId)
      .select('member_id');
    if (error) throw new SupabaseQueryError(error);
    return (data ?? []).length > 0;
  }
}
