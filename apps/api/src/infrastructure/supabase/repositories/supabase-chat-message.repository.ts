import type { ChatMessageFlag } from '@repo/validation';
import { Inject, Injectable } from '@nestjs/common';
import { fetchCountedPages } from '../supabase.utils';
import { SUPABASE_CLIENT } from '../supabase.provider';
import type {
  FrappSupabaseClient,
  TablesInsert,
  TablesUpdate,
} from '../database.types';
import type {
  ChannelPageOptions,
  IChatMessageRepository,
} from '#domain/repositories/chat.repository.interface';
import {
  ChatFirstTextError,
  ChatMessageCursorNotFoundError,
  ChatMessageDuplicateError,
} from '#domain/repositories/chat.repository.interface';
import { messageBegan } from '#domain/utils/channel-access';
import {
  PG_SHARED_CLOSED,
  PG_SHARED_TEXT_ONLY,
  PG_SHARED_WAIT,
  PG_UNIQUE_VIOLATION,
} from '#domain/constants/postgres-error-codes';
import {
  ActivityCardReads,
  ChannelLatestMessage,
  ChatMessage,
} from '#domain/entities/chat.entity';
import type { ImportantMessageRow } from '#domain/entities/chat-important.entity';
import { SupabaseQueryError } from '../supabase-query-error';
import { readOnceShared } from '../request-reads';
import { sharedReadKeys } from '../shared-read-keys';

const DEFAULT_MESSAGE_LIMIT = 50;

const FIRST_TEXT_REFUSALS: Readonly<
  Partial<Record<string, ChatFirstTextError['reason']>>
> = {
  [PG_SHARED_CLOSED]: 'closed',
  [PG_SHARED_TEXT_ONLY]: 'text_only',
  [PG_SHARED_WAIT]: 'wait',
};

/** The `idx_chat_messages_dedupe` key, present on every field. */
type DedupeKeyedInsert = TablesInsert<'chat_messages'> & {
  channel_id: string;
  sender_id: string | null;
  client_message_id: string;
};

/**
 * Whether a failed insert reads as a hit on `idx_chat_messages_dedupe`
 * (`channel_id, sender_id, client_message_id`): a 23505 on a row that carries
 * that whole key. Shared by `create` and `insertIdempotent` so the two cannot
 * disagree about what "already landed" means.
 *
 * It infers the index from the row, not from the error, so a row that also
 * supplies `id` or `external_message_id` and collides on one of those is
 * misread as a dedupe hit. No writer does that today: the live send and the
 * audit bridge set neither, and the importer sets no `client_message_id`.
 *
 * `sender_id` is checked for `undefined` rather than truthiness. A null sender
 * is a legitimate insert (an imported archive row), and a truthiness guard
 * would silently stop translating for any future null-sender writer that sets
 * a `client_message_id`.
 */
function isDedupeHit(
  error: { code?: string } | null,
  data: TablesInsert<'chat_messages'>,
): data is DedupeKeyedInsert {
  return (
    error?.code === PG_UNIQUE_VIOLATION &&
    !!data.channel_id &&
    data.sender_id !== undefined &&
    !!data.client_message_id
  );
}

/**
 * Every `chat_messages` column a client is served — deliberately NOT `*`.
 *
 * `content_search` is a STORED generated tsvector (20260823122000), and
 * PostgREST's `*` includes generated columns. A 50-message page would otherwise
 * ship 50 serialized lexeme vectors that nothing reads: `RawChatMessage` does
 * not declare the field and `normalizeRow` drops it. The cost scales with
 * exactly the archive import this column was added for.
 *
 * Adding a column to `chat_messages` means adding it here too. That is the
 * trade for not shipping the index payload to every reader. The same list is
 * copied into `activity_card_reads` (`chapter_cards`, #6061), which serves
 * Activity's cards: a column added here reaches those cards only through a
 * migration that re-creates that function with it. So does
 * `read_channel_open` (#8716), which serves a channel's first page.
 *
 * `external_message_id` is the deliberate exception, for the same reason
 * `content_search` is: no client reads it. It is a Discord snowflake used by the
 * importer's dedupe index and by the reply-resolution pass, both of which select
 * it explicitly. `RawChatMessage` in `@repo/chat-core` does not declare it and
 * `normalizeRow` would drop it, so listing it here would add bytes to every
 * message page for a field that is discarded on arrival.
 */
export const CHAT_MESSAGE_COLUMNS =
  'id, channel_id, sender_id, from_chapter_id, author_name, author_avatar_path, author_external_id, content, type, kind, payload, client_message_id, reply_to_id, metadata, mentions, thread_root_id, thread_reply_count, thread_last_reply_at, thread_recent_sender_ids, thread_last_reply, forwarded_from, link_preview, is_pinned, pinned_at, pinned_by, flag, flagged_by, flagged_at, edited_at, is_deleted, created_at' as const;

/** `ImportantMessageRow`'s. `read_channel_open` answers the same (#8804). */
const IMPORTANT_MESSAGE_COLUMNS =
  'id, sender_id, author_name, content, flagged_by, flagged_at, created_at' as const;

@Injectable()
export class SupabaseChatMessageRepository implements IChatMessageRepository {
  constructor(
    @Inject(SUPABASE_CLIENT)
    private readonly supabase: FrappSupabaseClient,
  ) {}

  /** Shared inside a read-only scope (`readOnceShared`). */
  findById(id: string): Promise<ChatMessage | null> {
    return readOnceShared(sharedReadKeys.message(id), () =>
      this.findByIdQuery(id),
    );
  }

  private async findByIdQuery(id: string): Promise<ChatMessage | null> {
    const { data, error } = await this.supabase
      .from('chat_messages')
      .select(CHAT_MESSAGE_COLUMNS)
      .eq('id', id)
      .maybeSingle();
    if (error) throw new SupabaseQueryError(error);
    return data;
  }

  async findDeletedAmong(
    ids: string[],
  ): Promise<{ id: string; channel_id: string }[]> {
    if (ids.length === 0) return [];
    const { data, error } = await this.supabase
      .from('chat_messages')
      .select('id, channel_id')
      .in('id', ids)
      .eq('is_deleted', true);
    if (error) throw new SupabaseQueryError(error);
    return data ?? [];
  }

  async findBegan(ids: readonly string[]): Promise<Map<string, string>> {
    const read = async (wanted: readonly string[]) => {
      if (wanted.length === 0) return [];
      const { data, error } = await this.supabase
        .from('chat_messages')
        .select('id, created_at, thread_root_id')
        .in('id', [...wanted]);
      if (error) throw new SupabaseQueryError(error);
      return data ?? [];
    };
    const messages = await read(ids);
    const roots = await read([
      ...new Set(messages.flatMap((message) => message.thread_root_id ?? [])),
    ]);
    const rootOf = new Map(roots.map((root) => [root.id, root]));
    return new Map(
      messages.map((message) => [
        message.id,
        messageBegan(message, rootOf.get(message.thread_root_id ?? '')),
      ]),
    );
  }

  async findLiveEventCards(
    chapterId: string,
    eventIds: readonly string[],
  ): Promise<ChatMessage[]> {
    if (eventIds.length === 0) return [];
    // Through the channel's chapter, as `findPollsByChapter` reads it: the
    // row carries no chapter of its own. `idx_chat_messages_event_cards`
    // (#8279) answers the event lookup.
    const { data, error } = await this.supabase
      .from('chat_messages')
      .select(
        `${CHAT_MESSAGE_COLUMNS}, chat_channels!chat_messages_channel_id_fkey!inner(chapter_id)`,
      )
      .eq('kind', 'event')
      .eq('is_deleted', false)
      .in('payload->>event_id', [...eventIds])
      .eq('chat_channels.chapter_id', chapterId);
    if (error) throw new SupabaseQueryError(error);
    return data ?? [];
  }

  async findLatestPerChannel(
    chapterId: string,
    userId: string,
  ): Promise<ChannelLatestMessage[]> {
    // One row per channel with a message, so paged and counted as the channel
    // list is (#6269): PostgREST caps an RPC's rows at 1000 with no error,
    // which dropped the preview of any channel past it. `channel_id` is
    // unique per row, so the order is total.
    const { rows: data } = await fetchCountedPages(
      (from, to, withCount) =>
        this.supabase
          .rpc(
            'get_channel_latest_messages',
            { p_chapter_id: chapterId, p_user_id: userId },
            withCount ? { count: 'exact' } : undefined,
          )
          .order('channel_id', { ascending: true })
          .range(from, to),
      { pageSize: 1000 },
    );
    return data.map((row) => ({
      ...row,
      // An `integer` from the RPC, but the count decides between "Attachment"
      // and "3 attachments", so coerce rather than trust the wire type.
      attachment_count: Number(row.attachment_count) || 0,
      // Absent until `20261114153147` is applied; a missing column is no GIF.
      has_gif: row.has_gif === true,
      // Absent until `20261118173407` is applied, and anything but the two
      // words is no status, so a row never claims a read it can't vouch for.
      read_status:
        row.read_status === 'sent' || row.read_status === 'read'
          ? row.read_status
          : null,
    }));
  }

  /**
   * The newest page (no cursor) is shared inside a read-only scope
   * (`readOnceShared`), where the channel open's early read has put it.
   */
  findByChannel(
    channelId: string,
    options?: ChannelPageOptions,
  ): Promise<ChatMessage[]> {
    if (options?.before || options?.since || options?.notBefore) {
      return this.findByChannelQuery(channelId, options);
    }
    const limit = options?.limit ?? DEFAULT_MESSAGE_LIMIT;
    return readOnceShared(sharedReadKeys.newestMessages(channelId, limit), () =>
      this.findByChannelQuery(channelId, { limit }),
    );
  }

  private async findByChannelQuery(
    channelId: string,
    options?: ChannelPageOptions,
  ): Promise<ChatMessage[]> {
    let query = this.supabase
      .from('chat_messages')
      .select(CHAT_MESSAGE_COLUMNS)
      .eq('channel_id', channelId)
      // The timeline only: a thread reply lives in its thread (#3785), read
      // through `SupabaseChatThreadRepository.findReplies`.
      .is('thread_root_id', null)
      .order('created_at', { ascending: false })
      .limit(options?.limit ?? DEFAULT_MESSAGE_LIMIT);

    if (options?.before) {
      query = query.lt('created_at', options.before);
    }
    if (options?.notBefore) {
      query = query.gte('created_at', options.notBefore);
    }

    // `since` is a message UUID: messages created AFTER that message, for the
    // reconnect and poll backfill (the client already holds the `since`
    // message). Still newest first under the same limit, so a full page is
    // the newest `limit` rows after the cursor and may not reach back to it;
    // the client treats it that way (`mergeSincePage` in chat-core, #2807).
    //
    // The pivot lookup is scoped to this channel so a UUID from another
    // channel can't shift the window, and a cursor that finds nothing is
    // refused rather than ignored: ignoring it answered with the channel's
    // newest page, which a client merged as "everything after my cursor".
    if (options?.since) {
      const { data: pivot, error: pivotError } = await this.supabase
        .from('chat_messages')
        .select('created_at')
        .eq('id', options.since)
        .eq('channel_id', channelId)
        .maybeSingle();
      if (pivotError) throw new SupabaseQueryError(pivotError);
      if (
        !pivot ||
        (options.notBefore &&
          Date.parse(pivot.created_at) < Date.parse(options.notBefore))
      ) {
        throw new ChatMessageCursorNotFoundError(channelId, options.since);
      }
      // Strictly after the pivot's instant. A row tied with it would be
      // skipped, but no write path produces one a cursor can sit on: live
      // rows are single-row inserts, and imported batches never reach a
      // cursor over Realtime. `gte` was tried and cost more than it guarded
      // (#3055).
      query = query.gt('created_at', pivot.created_at);
    }

    const { data, error } = await query;
    if (error) throw new SupabaseQueryError(error);
    return data || [];
  }

  async findPinnedByChannel(channelId: string): Promise<ChatMessage[]> {
    const { data, error } = await this.supabase
      .from('chat_messages')
      .select(CHAT_MESSAGE_COLUMNS)
      .eq('channel_id', channelId)
      .eq('is_pinned', true)
      // A deleted message leaves the conversation, its pin with it.
      .eq('is_deleted', false)
      .order('pinned_at', { ascending: false });
    if (error) throw new SupabaseQueryError(error);
    return data || [];
  }

  /**
   * One page of a channel's live timeline messages flagged Important since
   * `flaggedSince`, most recently flagged first (ties by id, so pages never
   * overlap), for the Important strip (#4186). Thread replies and deleted
   * messages never count, which is also the partial index's predicate
   * (`idx_chat_messages_channel_important`).
   *
   * The first page is shared inside a read-only scope (`readOnceShared`), where
   * `readChannelOpenEarly` may have read it a moment before `flaggedSince` was
   * worked out, so what has left the window since is dropped here.
   */
  async findImportantInChannel(
    channelId: string,
    flaggedSince: string,
    page: { offset: number; limit: number },
  ): Promise<ImportantMessageRow[]> {
    const read = () => this.findImportantQuery(channelId, flaggedSince, page);
    if (page.offset > 0) return read();
    const rows = await readOnceShared(
      sharedReadKeys.importantMessages(channelId, page.limit),
      read,
    );
    const since = Date.parse(flaggedSince);
    return rows.filter((row) => Date.parse(row.flagged_at ?? '') >= since);
  }

  private async findImportantQuery(
    channelId: string,
    flaggedSince: string,
    page: { offset: number; limit: number },
  ): Promise<ImportantMessageRow[]> {
    const { data, error } = await this.supabase
      .from('chat_messages')
      .select(IMPORTANT_MESSAGE_COLUMNS)
      .eq('channel_id', channelId)
      .eq('flag', 'important')
      .eq('is_deleted', false)
      .is('thread_root_id', null)
      .gte('flagged_at', flaggedSince)
      .order('flagged_at', { ascending: false })
      .order('id', { ascending: false })
      .range(page.offset, page.offset + page.limit - 1);
    if (error) throw new SupabaseQueryError(error);
    return data || [];
  }

  async countPinnedByChannel(channelId: string): Promise<number> {
    const { count, error } = await this.supabase
      .from('chat_messages')
      .select('*', { count: 'exact', head: true })
      .eq('channel_id', channelId)
      .eq('is_pinned', true)
      // A deleted pin is not listed, so it holds no place toward the cap.
      .eq('is_deleted', false);
    if (error) throw new SupabaseQueryError(error);
    return count ?? 0;
  }

  async readActivityCards(
    chapterId: string,
    userId: string,
    options: { limit: number; polls: boolean; cards: boolean },
  ): Promise<ActivityCardReads> {
    const { data, error } = await this.supabase.rpc('activity_card_reads', {
      p_chapter_id: chapterId,
      p_user_id: userId,
      p_limit: options.limit,
      p_polls: options.polls,
      p_cards: options.cards,
    });
    if (error) throw new SupabaseQueryError(error);
    if (!data) throw new Error('activity_card_reads returned nothing');
    return data;
  }

  async findByClientMessageId(
    channelId: string,
    senderId: string | null,
    clientMessageId: string,
  ): Promise<ChatMessage | null> {
    const query = this.supabase
      .from('chat_messages')
      .select(CHAT_MESSAGE_COLUMNS)
      .eq('channel_id', channelId)
      .eq('client_message_id', clientMessageId);

    // `.eq('sender_id', null)` renders as `sender_id=eq.null`, which PostgREST
    // matches against nothing — SQL `= NULL` is never true. The archive
    // importer writes rows with no sender, so the dedupe re-select has to spell
    // that arm as `IS NULL` or it reports "no existing row" for a row that is
    // right there and the caller re-raises the unique violation as a 5xx.
    const scoped =
      senderId === null
        ? query.is('sender_id', null)
        : query.eq('sender_id', senderId);

    const { data, error } = await scoped.maybeSingle();
    if (error) throw new SupabaseQueryError(error);
    return data;
  }

  async findAuthorAvatarPaths(
    channelId: string,
    messageIds: string[],
  ): Promise<string[]> {
    if (messageIds.length === 0) return [];
    const { data, error } = await this.supabase
      .from('chat_messages')
      .select('author_avatar_path')
      .eq('channel_id', channelId)
      .in('id', messageIds)
      .not('author_avatar_path', 'is', null);
    if (error) throw new SupabaseQueryError(error);
    return [
      ...new Set(
        (data ?? [])
          .map((row) => row.author_avatar_path)
          .filter((path): path is string => !!path),
      ),
    ];
  }

  async create(data: TablesInsert<'chat_messages'>): Promise<ChatMessage> {
    const { data: created, error } = await this.supabase
      .from('chat_messages')
      .insert(data)
      .select()
      .single();
    if (error) {
      // Translate the partial-unique-index hit on (channel_id, sender_id,
      // client_message_id) into a typed error so the service can re-select
      // and return the existing row instead of surfacing a 5xx.
      //
      // This covers the *live send* retry only. The importer's collision is a
      // different index — `idx_chat_messages_external_dedupe` on
      // (channel_id, external_message_id), see 20260824120000_discord_import.sql
      // — and a different write path: it reads which snowflakes already exist
      // and inserts only the rest, so a re-run never reaches this translation
      // at all. (It cannot upsert: PostgREST will not use a partial unique
      // index as an ON CONFLICT arbiter.)
      if (isDedupeHit(error, data)) {
        throw new ChatMessageDuplicateError(
          data.channel_id,
          data.sender_id,
          data.client_message_id,
        );
      }
      const refused = FIRST_TEXT_REFUSALS[error.code];
      if (refused) throw new ChatFirstTextError(refused);
      throw new SupabaseQueryError(error);
    }
    return created;
  }

  async insertIdempotent(
    data: TablesInsert<'chat_messages'>,
  ): Promise<'inserted' | 'duplicate'> {
    const { error } = await this.supabase.from('chat_messages').insert(data);
    // `create`'s guard: on a row without the whole dedupe key, a 23505 is
    // some other unique index and an error, not a row that already landed.
    if (isDedupeHit(error, data)) return 'duplicate';
    if (error) throw new SupabaseQueryError(error);
    return 'inserted';
  }

  async compareAndSetFlag(
    id: string,
    expected: {
      flag: ChatMessageFlag | null;
      flagged_by: string | null;
      requireLive: boolean;
    },
    data: Pick<
      TablesUpdate<'chat_messages'>,
      'flag' | 'flagged_by' | 'flagged_at'
    >,
  ): Promise<ChatMessage | null> {
    let query = this.supabase.from('chat_messages').update(data).eq('id', id);
    query =
      expected.flag === null
        ? query.is('flag', null)
        : query.eq('flag', expected.flag);
    query =
      expected.flagged_by === null
        ? query.is('flagged_by', null)
        : query.eq('flagged_by', expected.flagged_by);
    if (expected.requireLive) query = query.eq('is_deleted', false);
    const { data: updated, error } = await query
      .select(CHAT_MESSAGE_COLUMNS)
      .maybeSingle();
    if (error) throw new SupabaseQueryError(error);
    return updated;
  }

  async updateIfLive(
    id: string,
    data: TablesUpdate<'chat_messages'>,
  ): Promise<ChatMessage | null> {
    const { data: updated, error } = await this.supabase
      .from('chat_messages')
      .update(data)
      .eq('id', id)
      .eq('is_deleted', false)
      .select(CHAT_MESSAGE_COLUMNS)
      .maybeSingle();
    if (error) throw new SupabaseQueryError(error);
    return updated;
  }

  async updateIfLiveAndUnscheduled(
    id: string,
    data: TablesUpdate<'chat_messages'>,
  ): Promise<ChatMessage | null> {
    const { data: updated, error } = await this.supabase
      .from('chat_messages')
      .update(data)
      .eq('id', id)
      .eq('is_deleted', false)
      .is('payload->event_id', null)
      .select(CHAT_MESSAGE_COLUMNS)
      .maybeSingle();
    if (error) throw new SupabaseQueryError(error);
    return updated;
  }

  async updateIfLiveAndUnended(
    id: string,
    data: TablesUpdate<'chat_messages'>,
  ): Promise<ChatMessage | null> {
    const { data: updated, error } = await this.supabase
      .from('chat_messages')
      .update(data)
      .eq('id', id)
      .eq('is_deleted', false)
      .is('payload->event_id', null)
      .is('payload->ended_at', null)
      .select(CHAT_MESSAGE_COLUMNS)
      .maybeSingle();
    if (error) throw new SupabaseQueryError(error);
    return updated;
  }

  async update(
    id: string,
    data: TablesUpdate<'chat_messages'>,
  ): Promise<ChatMessage> {
    const { data: updated, error } = await this.supabase
      .from('chat_messages')
      .update(data)
      .eq('id', id)
      .select()
      .single();
    if (error) throw new SupabaseQueryError(error);
    return updated;
  }
}
