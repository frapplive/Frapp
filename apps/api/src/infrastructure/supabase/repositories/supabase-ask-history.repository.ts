import { Inject, Injectable } from '@nestjs/common';
import { SUPABASE_CLIENT } from '../supabase.provider';
import type { FrappSupabaseClient, TablesInsert } from '../database.types';
import { SupabaseQueryError } from '../supabase-query-error';
import { fetchAllPages } from '../supabase.utils';
import { chunkIds } from '#domain/utils/chunk-ids';
import type {
  AskConversationRow,
  AskConversationTurnRow,
} from '#domain/entities/ask-history.entity';
import type {
  AskConversationOwner,
  AskConversationTally,
  AskSuggestionOutcome,
  AskTurnAuthors,
  IAskHistoryRepository,
} from '#domain/repositories/ask-history.repository.interface';

const CONVERSATION_SELECT =
  'id, chapter_id, member_id, user_id, sealed_title, created_at, updated_at, last_opened_at';
const TURN_SELECT =
  'id, conversation_id, chapter_id, user_id, position, sealed, chat_author_ids, suggestion_ids, created_at';
/** Postgres `unique_violation`: another turn took the same position. */
const UNIQUE_VIOLATION = '23505';
/** Postgres `foreign_key_violation`: the chat (or the member) is gone. */
const FOREIGN_KEY_VIOLATION = '23503';
/** Two turns of one chat at once is rare; a few tries settle it. */
const APPEND_TRIES = 3;
/** Photo paths per `in` filter: each is about three ids long. */
const PHOTO_PATH_CHUNK = 30;

/**
 * `ai_ask_conversations` and `ai_ask_conversation_turns` through the service
 * role (#7363, `20261208180921_ask_conversations.sql`).
 *
 * Every read and write a member's request makes is keyed by the owner's user
 * and chapter as well as the chat's id, so no route can reach another
 * member's chat by guessing an id. Three writes are not, on purpose: a No on
 * the AI sheet deletes a person's chats everywhere
 * (`deleteConversationsByUser`), the sweep deletes whatever has gone 90 days
 * unopened wherever it is (`deleteConversationsOpenedBefore`), and an author
 * who stops sharing chat has their words taken out of other members' turns
 * (`findTurnsReadingAuthor`, `replaceTurn`).
 */
@Injectable()
export class SupabaseAskHistoryRepository implements IAskHistoryRepository {
  constructor(
    @Inject(SUPABASE_CLIENT) private readonly supabase: FrappSupabaseClient,
  ) {}

  async createConversation(input: {
    owner: AskConversationOwner;
    memberId: string;
    sealedTitle: string;
    now: Date;
  }): Promise<AskConversationRow | null> {
    const at = input.now.toISOString();
    const row: TablesInsert<'ai_ask_conversations'> = {
      chapter_id: input.owner.chapterId,
      member_id: input.memberId,
      user_id: input.owner.userId,
      sealed_title: input.sealedTitle,
      created_at: at,
      updated_at: at,
      last_opened_at: at,
    };
    const { data, error } = await this.supabase
      .from('ai_ask_conversations')
      .insert(row)
      .select(CONVERSATION_SELECT)
      .single();
    if (error) {
      if (error.code === FOREIGN_KEY_VIOLATION) return null;
      throw new SupabaseQueryError(error);
    }
    return data;
  }

  async findConversation(
    id: string,
    owner: AskConversationOwner,
    openedAfter: Date,
  ): Promise<AskConversationRow | null> {
    const { data, error } = await this.supabase
      .from('ai_ask_conversations')
      .select(CONVERSATION_SELECT)
      .eq('id', id)
      .eq('user_id', owner.userId)
      .eq('chapter_id', owner.chapterId)
      .gt('last_opened_at', openedAfter.toISOString())
      .maybeSingle();
    if (error) throw new SupabaseQueryError(error);
    return data ?? null;
  }

  async listConversations(
    owner: AskConversationOwner,
    openedAfter: Date,
  ): Promise<AskConversationRow[]> {
    // Paged, so every chat is there: the clients order them by
    // `updated_at`, and one response's cap would drop the tail of this
    // order without a word.
    return fetchAllPages(
      (from, to, withCount) =>
        this.supabase
          .from('ai_ask_conversations')
          .select(
            CONVERSATION_SELECT,
            withCount ? { count: 'exact' } : undefined,
          )
          .eq('user_id', owner.userId)
          .eq('chapter_id', owner.chapterId)
          .gt('last_opened_at', openedAfter.toISOString())
          .order('last_opened_at', { ascending: false })
          .order('id', { ascending: true })
          .range(from, to),
      { pageSize: 1000 },
    );
  }

  async appendTurn(input: {
    conversation: Pick<AskConversationRow, 'id' | 'chapter_id' | 'user_id'>;
    sealed: string;
    chatAuthorIds: readonly string[];
    suggestionIds: readonly string[];
    now: Date;
  }): Promise<boolean> {
    const at = input.now.toISOString();
    for (let attempt = 0; attempt < APPEND_TRIES; attempt += 1) {
      const { data: last, error: lastError } = await this.supabase
        .from('ai_ask_conversation_turns')
        .select('position')
        .eq('conversation_id', input.conversation.id)
        .order('position', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (lastError) throw new SupabaseQueryError(lastError);
      const row: TablesInsert<'ai_ask_conversation_turns'> = {
        conversation_id: input.conversation.id,
        chapter_id: input.conversation.chapter_id,
        user_id: input.conversation.user_id,
        position: last ? last.position + 1 : 0,
        sealed: input.sealed,
        chat_author_ids: [...new Set(input.chatAuthorIds)],
        suggestion_ids: [...new Set(input.suggestionIds)],
        created_at: at,
      };
      const { error } = await this.supabase
        .from('ai_ask_conversation_turns')
        .insert(row);
      if (!error) {
        const { error: touchError } = await this.supabase
          .from('ai_ask_conversations')
          .update({ updated_at: at, last_opened_at: at })
          .eq('id', input.conversation.id);
        if (touchError) throw new SupabaseQueryError(touchError);
        return true;
      }
      if (error.code === FOREIGN_KEY_VIOLATION) return false;
      if (error.code !== UNIQUE_VIOLATION) throw new SupabaseQueryError(error);
    }
    throw new Error('Ask History: a turn could not take a position');
  }

  async tallyConversations(
    conversationIds: readonly string[],
  ): Promise<Map<string, AskConversationTally>> {
    const tallies = new Map<string, AskConversationTally>();
    for (const chunk of chunkIds([...new Set(conversationIds)])) {
      // Paged: a hundred chats can hold more turns than one response's cap.
      const rows = await fetchAllPages(
        (from, to, withCount) =>
          this.supabase
            .from('ai_ask_conversation_turns')
            .select(
              'id, conversation_id, suggestion_ids',
              withCount ? { count: 'exact' } : undefined,
            )
            .in('conversation_id', chunk)
            .order('id', { ascending: true })
            .range(from, to),
        { pageSize: 1000 },
      );
      for (const row of rows) {
        const tally = tallies.get(row.conversation_id) ?? {
          questions: 0,
          suggestionIds: [],
        };
        tally.questions += 1;
        tally.suggestionIds.push(...(row.suggestion_ids ?? []));
        tallies.set(row.conversation_id, tally);
      }
    }
    return tallies;
  }

  async findSuggestionOutcomes(
    chapterId: string,
    suggestionIds: readonly string[],
  ): Promise<AskSuggestionOutcome[]> {
    const outcomes: AskSuggestionOutcome[] = [];
    // A hundred ids read at most a hundred rows, under any response cap.
    for (const chunk of chunkIds([...new Set(suggestionIds)])) {
      const { data, error } = await this.supabase
        .from('ai_suggestions')
        .select('id, kind, status')
        .eq('chapter_id', chapterId)
        .in('id', chunk);
      if (error) throw new SupabaseQueryError(error);
      outcomes.push(...(data ?? []));
    }
    return outcomes;
  }

  async listTurns(conversationId: string): Promise<AskConversationTurnRow[]> {
    const { data, error } = await this.supabase
      .from('ai_ask_conversation_turns')
      .select(TURN_SELECT)
      .eq('conversation_id', conversationId)
      .order('position', { ascending: true });
    if (error) throw new SupabaseQueryError(error);
    return data ?? [];
  }

  async markOpened(conversationId: string, now: Date): Promise<void> {
    const { error } = await this.supabase
      .from('ai_ask_conversations')
      .update({ last_opened_at: now.toISOString() })
      .eq('id', conversationId);
    if (error) throw new SupabaseQueryError(error);
  }

  async rename(
    id: string,
    owner: AskConversationOwner,
    sealedTitle: string,
  ): Promise<boolean> {
    const { data, error } = await this.supabase
      .from('ai_ask_conversations')
      .update({ sealed_title: sealedTitle })
      .eq('id', id)
      .eq('user_id', owner.userId)
      .eq('chapter_id', owner.chapterId)
      .select('id');
    if (error) throw new SupabaseQueryError(error);
    return (data?.length ?? 0) > 0;
  }

  async deleteConversation(
    id: string,
    owner: AskConversationOwner,
  ): Promise<boolean> {
    const { data, error } = await this.supabase
      .from('ai_ask_conversations')
      .delete()
      .eq('id', id)
      .eq('user_id', owner.userId)
      .eq('chapter_id', owner.chapterId)
      .select('id');
    if (error) throw new SupabaseQueryError(error);
    return (data?.length ?? 0) > 0;
  }

  async deleteConversations(owner: AskConversationOwner): Promise<number> {
    const { data, error } = await this.supabase
      .from('ai_ask_conversations')
      .delete()
      .eq('user_id', owner.userId)
      .eq('chapter_id', owner.chapterId)
      .select('id');
    if (error) throw new SupabaseQueryError(error);
    return data?.length ?? 0;
  }

  async deleteConversationsByUser(userId: string): Promise<number> {
    const { data, error } = await this.supabase
      .from('ai_ask_conversations')
      .delete()
      .eq('user_id', userId)
      .select('id');
    if (error) throw new SupabaseQueryError(error);
    return data?.length ?? 0;
  }

  async deleteConversationsOpenedBefore(cutoff: Date): Promise<number> {
    const { data, error } = await this.supabase
      .from('ai_ask_conversations')
      .delete()
      .lte('last_opened_at', cutoff.toISOString())
      .select('id');
    if (error) throw new SupabaseQueryError(error);
    return data?.length ?? 0;
  }

  async findTurnsReadingAuthor(
    authorId: string,
    limit: number,
  ): Promise<AskConversationTurnRow[]> {
    const { data, error } = await this.supabase
      .from('ai_ask_conversation_turns')
      .select(TURN_SELECT)
      .contains('chat_author_ids', [authorId])
      .order('id', { ascending: true })
      .limit(limit);
    if (error) throw new SupabaseQueryError(error);
    return data ?? [];
  }

  async listTurnsReadingChat(
    afterId: string | null,
    limit: number,
  ): Promise<AskTurnAuthors[]> {
    let query = this.supabase
      .from('ai_ask_conversation_turns')
      .select('id, conversation_id, chapter_id, user_id, chat_author_ids')
      .filter('chat_author_ids', 'neq', '{}')
      .order('id', { ascending: true })
      .limit(limit);
    if (afterId !== null) query = query.gt('id', afterId);
    const { data, error } = await query;
    if (error) throw new SupabaseQueryError(error);
    return data ?? [];
  }

  async findTurn(id: string): Promise<AskConversationTurnRow | null> {
    const { data, error } = await this.supabase
      .from('ai_ask_conversation_turns')
      .select(TURN_SELECT)
      .eq('id', id)
      .maybeSingle();
    if (error) throw new SupabaseQueryError(error);
    return data ?? null;
  }

  async deleteTurn(id: string): Promise<void> {
    const { error } = await this.supabase
      .from('ai_ask_conversation_turns')
      .delete()
      .eq('id', id);
    if (error) throw new SupabaseQueryError(error);
  }

  async replaceTurn(
    id: string,
    sealed: string,
    chatAuthorIds: readonly string[],
  ): Promise<void> {
    const { error } = await this.supabase
      .from('ai_ask_conversation_turns')
      .update({ sealed, chat_author_ids: [...chatAuthorIds] })
      .eq('id', id);
    if (error) throw new SupabaseQueryError(error);
  }

  async keepPhotos(
    rows: readonly {
      storagePath: string;
      conversationId: string;
      owner: AskConversationOwner;
    }[],
  ): Promise<void> {
    if (rows.length === 0) return;
    const { error } = await this.supabase.from('ai_ask_photos').upsert(
      rows.map((row) => ({
        storage_path: row.storagePath,
        conversation_id: row.conversationId,
        chapter_id: row.owner.chapterId,
        user_id: row.owner.userId,
      })),
      { onConflict: 'storage_path', ignoreDuplicates: true },
    );
    if (error) throw new SupabaseQueryError(error);
  }

  async photoPathsOf(
    filter:
      | { conversationId: string; owner: AskConversationOwner }
      | { owner: AskConversationOwner }
      | { userId: string },
  ): Promise<string[]> {
    let query = this.supabase.from('ai_ask_photos').select('storage_path');
    if ('userId' in filter) {
      query = query.eq('user_id', filter.userId);
    } else {
      query = query
        .eq('user_id', filter.owner.userId)
        .eq('chapter_id', filter.owner.chapterId);
      if ('conversationId' in filter) {
        query = query.eq('conversation_id', filter.conversationId);
      }
    }
    const { data, error } = await query;
    if (error) throw new SupabaseQueryError(error);
    return (data ?? []).map((row) => row.storage_path);
  }

  async photoPathsStillKept(paths: readonly string[]): Promise<string[]> {
    const kept: string[] = [];
    // A path is three ids long, so a third as many fit the request line.
    for (const batch of chunkIds(paths, PHOTO_PATH_CHUNK)) {
      const { data, error } = await this.supabase
        .from('ai_ask_photos')
        .select('storage_path')
        .in('storage_path', batch);
      if (error) throw new SupabaseQueryError(error);
      kept.push(...(data ?? []).map((row) => row.storage_path));
    }
    return kept;
  }
}
