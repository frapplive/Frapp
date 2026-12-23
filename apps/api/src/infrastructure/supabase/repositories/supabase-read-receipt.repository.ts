import { Inject, Injectable } from '@nestjs/common';
import { SUPABASE_CLIENT } from '../supabase.provider';
import type { FrappSupabaseClient, TablesInsert } from '../database.types';
import type {
  ChannelReadResult,
  IChannelReadReceiptRepository,
} from '#domain/repositories/chat.repository.interface';
import {
  ChannelReadReceipt,
  ChannelUnreadCount,
} from '#domain/entities/chat.entity';
import { SupabaseQueryError } from '../supabase-query-error';
import { fetchCountedPages } from '../supabase.utils';
import { readOnceShared } from '../request-reads';
import { sharedReadKeys } from '../shared-read-keys';

@Injectable()
export class SupabaseReadReceiptRepository implements IChannelReadReceiptRepository {
  constructor(
    @Inject(SUPABASE_CLIENT)
    private readonly supabase: FrappSupabaseClient,
  ) {}

  async upsert(
    channelId: string,
    userId: string,
    lastReadAt: string,
  ): Promise<ChannelReadReceipt> {
    const row: TablesInsert<'channel_read_receipts'> = {
      channel_id: channelId,
      user_id: userId,
      last_read_at: lastReadAt,
    };
    const { data, error } = await this.supabase
      .from('channel_read_receipts')
      .upsert(row, { onConflict: 'channel_id,user_id' })
      .select()
      .single();
    if (error) throw new SupabaseQueryError(error);
    return data;
  }

  async getUnreadCounts(
    chapterId: string,
    userId: string,
  ): Promise<ChannelUnreadCount[]> {
    // One row per channel in the chapter, DMs included, so paged and counted
    // as the channel list is (#6269): PostgREST caps an RPC's rows at 1000
    // with no error, which dropped the badge of any channel past it.
    // `channel_id` is unique per row, so the order is total.
    const rows = await readOnceShared(
      sharedReadKeys.unreadCounts(chapterId, userId),
      () => this.getUnreadCountsQuery(chapterId, userId),
    );
    return rows.map(toUnreadCount);
  }

  private async getUnreadCountsQuery(
    chapterId: string,
    userId: string,
  ): Promise<UnreadCountRow[]> {
    const { rows } = await fetchCountedPages(
      (from, to, withCount) =>
        this.supabase
          .rpc(
            'get_channel_unread_counts',
            { p_chapter_id: chapterId, p_user_id: userId },
            withCount ? { count: 'exact' } : undefined,
          )
          .order('channel_id', { ascending: true })
          .range(from, to),
      { pageSize: 1000 },
    );
    return rows;
  }

  /**
   * The counts, the stamp and the notification clear in one call
   * (`mark_channel_read`): a read is made on every channel open and as
   * messages arrive, and each call is a round trip to the database.
   */
  async markRead(input: {
    channelId: string;
    chapterId: string;
    userId: string;
    readAt: string;
    withPrevious: boolean;
  }): Promise<ChannelReadResult> {
    const { data, error } = await this.supabase.rpc('mark_channel_read', {
      p_chapter_id: input.chapterId,
      p_user_id: input.userId,
      p_channel_id: input.channelId,
      p_read_at: input.readAt,
      p_with_previous: input.withPrevious,
    });
    if (error) throw new SupabaseQueryError(error);
    return {
      receipt: data.receipt,
      previous: data.previous ? toUnreadCount(data.previous) : null,
      previousError: data.previous_error,
      clearError: data.clear_error,
    };
  }

  async hideDirectMessage(
    channelId: string,
    chapterId: string,
    userId: string,
  ): Promise<ChannelReadReceipt | null> {
    const { data, error } = await this.supabase.rpc('hide_direct_message', {
      p_channel_id: channelId,
      p_chapter_id: chapterId,
      p_user_id: userId,
    });
    if (error) throw new SupabaseQueryError(error);
    return data?.[0] ?? null;
  }

  async unhideChannel(channelId: string, userId: string): Promise<void> {
    const { error } = await this.supabase
      .from('channel_read_receipts')
      .update({ hidden_at: null })
      .eq('channel_id', channelId)
      .eq('user_id', userId)
      .not('hidden_at', 'is', null);
    if (error) throw new SupabaseQueryError(error);
  }

  /** Shared inside a bootstrap's sections (`readOnceShared`, #5755). */
  async findHiddenChannelIds(
    chapterId: string,
    userId: string,
  ): Promise<Set<string>> {
    const ids = await readOnceShared(
      sharedReadKeys.hiddenChannels(chapterId, userId),
      () => this.findHiddenChannelIdsQuery(chapterId, userId),
    );
    return new Set(ids);
  }

  private async findHiddenChannelIdsQuery(
    chapterId: string,
    userId: string,
  ): Promise<string[]> {
    const { data, error } = await this.supabase.rpc('get_hidden_channel_ids', {
      p_chapter_id: chapterId,
      p_user_id: userId,
    });
    if (error) throw new SupabaseQueryError(error);
    return (data ?? []).map((row) => row.channel_id);
  }
}

type UnreadCountRow = {
  channel_id: string;
  unread_count: number | string;
  mention_count: number | string;
  last_read_at?: string | null;
  first_unread_at?: string | null;
};

/**
 * `bigint` crosses PostgREST as a JSON number for these magnitudes, but the
 * counts are the whole point of the call, so coerce rather than trust the wire
 * type: a string here would silently render as "12" + "3" concatenated in any
 * arithmetic downstream.
 */
function toUnreadCount(row: UnreadCountRow): ChannelUnreadCount {
  return {
    channel_id: row.channel_id,
    unread_count: Number(row.unread_count),
    mention_count: Number(row.mention_count),
    last_read_at: row.last_read_at ?? null,
    first_unread_at: row.first_unread_at ?? null,
  };
}
