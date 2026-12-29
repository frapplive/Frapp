import { Inject, Injectable } from '@nestjs/common';
import type { ChatSharedStop } from '#domain/entities/chat-moderation.entity';
import type {
  ChatChannelReader,
  SharedConversationPeopleRead,
  SharedConversationRow,
} from '#domain/entities/shared-conversation.entity';
import type {
  ISharedConversationRepository,
  SharedSeat,
} from '#domain/repositories/shared-conversation.repository.interface';
import { SUPABASE_CLIENT } from '../supabase.provider';
import type { FrappSupabaseClient } from '../database.types';
import { SupabaseQueryError } from '../supabase-query-error';
import { fetchCountedPages } from '../supabase.utils';

/**
 * Every rule about who is in one of these conversations, and from when, is in
 * the functions called here, which the live signals and the clients' own reads
 * use too.
 */
@Injectable()
export class SupabaseSharedConversationRepository implements ISharedConversationRepository {
  constructor(
    @Inject(SUPABASE_CLIENT)
    private readonly supabase: FrappSupabaseClient,
  ) {}

  async findSeats(
    userId: string,
    chapterId: string,
    channelIds?: readonly string[],
  ): Promise<SharedSeat[]> {
    if (channelIds?.length === 0) return [];
    const { data, error } = await this.supabase.rpc('chat_shared_seats', {
      p_user_id: userId,
      p_chapter_id: chapterId,
      p_channel_ids: channelIds ? [...channelIds] : null,
    });
    if (error) throw new SupabaseQueryError(error);
    return (data ?? []).map(({ channel, since, council, stopped }) => ({
      channel: {
        ...channel,
        seat: { chapter_id: chapterId, since, council },
      },
      stopped,
    }));
  }

  async findForPerson(
    chapterId: string,
    userId: string,
  ): Promise<SharedConversationRow[]> {
    const { data, error } = await this.supabase.rpc('shared_conversations', {
      p_chapter_id: chapterId,
      p_user_id: userId,
    });
    if (error) throw new SupabaseQueryError(error);
    return data ?? [];
  }

  async findPeople(
    channelId: string,
    viewerUserId: string,
  ): Promise<SharedConversationPeopleRead | null> {
    const { data, error } = await this.supabase.rpc(
      'shared_conversation_people',
      { p_channel_id: channelId, p_viewer_id: viewerUserId },
    );
    if (error) throw new SupabaseQueryError(error);
    return data;
  }

  /**
   * Paged: PostgREST cuts an answer at 1000 rows with no error, and a public
   * channel's readers are its whole chapter.
   */
  async findReaders(channelId: string): Promise<ChatChannelReader[]> {
    const { rows } = await fetchCountedPages(
      (from, to, withCount) =>
        this.supabase
          .rpc(
            'chat_channel_people',
            { p_channel_id: channelId },
            withCount ? { count: 'exact' } : undefined,
          )
          .order('user_id', { ascending: true })
          .range(from, to),
      { pageSize: 1000 },
    );
    return rows;
  }

  async findStop(
    userId: string,
  ): Promise<Pick<ChatSharedStop, 'until'> | null> {
    const { data, error } = await this.supabase
      .from('chat_shared_stops')
      .select('until')
      .eq('user_id', userId)
      .maybeSingle();
    if (error) throw new SupabaseQueryError(error);
    if (!data) return null;
    return data.until && Date.parse(data.until) <= Date.now() ? null : data;
  }

  async stop(stop: Omit<ChatSharedStop, 'created_at'>): Promise<void> {
    const { error } = await this.supabase
      .from('chat_shared_stops')
      .upsert(
        { ...stop, created_at: new Date().toISOString() },
        { onConflict: 'user_id' },
      );
    if (error) throw new SupabaseQueryError(error);
  }

  async liftStop(userId: string): Promise<void> {
    const { error } = await this.supabase
      .from('chat_shared_stops')
      .delete()
      .eq('user_id', userId);
    if (error) throw new SupabaseQueryError(error);
  }
}
