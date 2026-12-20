import { Inject, Injectable } from '@nestjs/common';
import type {
  CatchUpMessagePlace,
  CatchUpMessageRow,
  CatchUpStretch,
  IChatCatchUpRepository,
} from '#domain/repositories/chat-catch-up.repository.interface';
import {
  CHAPTER_CHANNEL_TYPES,
  WRITTEN_MESSAGE_KINDS,
} from '#domain/utils/chat-catch-up';
import type { FrappSupabaseClient } from '../database.types';
import { SUPABASE_CLIENT } from '../supabase.provider';
import { SupabaseQueryError } from '../supabase-query-error';
import { chunkIds } from '#domain/utils/chunk-ids';

/**
 * The message's own channel, named by its foreign key (two relationships
 * link the tables, #4087), and required: a row whose channel fails the
 * filters below is not returned.
 */
const COLUMNS =
  'id, sender_id, content, created_at, thread_root_id, mentions, kind, chat_channels!chat_messages_channel_id_fkey!inner(chapter_id, type, is_audit_log)';

const WRITTEN_KINDS = WRITTEN_MESSAGE_KINDS;

interface Row extends CatchUpMessageRow {
  chat_channels?: unknown;
}

interface RootRow extends Row {
  is_deleted: boolean;
}

function isWrittenRow(row: RootRow): boolean {
  return (
    !row.is_deleted &&
    row.kind !== undefined &&
    (WRITTEN_KINDS as readonly string[]).includes(row.kind) &&
    row.content !== ''
  );
}

function toMessage(row: Row): CatchUpMessageRow {
  return {
    id: row.id,
    sender_id: row.sender_id,
    content: row.content,
    created_at: row.created_at,
    thread_root_id: row.thread_root_id,
    mentions: row.mentions,
    kind: row.kind,
  };
}

function oldestFirst(rows: CatchUpMessageRow[]): CatchUpMessageRow[] {
  return [...rows].sort(
    (a, b) =>
      Date.parse(a.created_at) - Date.parse(b.created_at) ||
      a.id.localeCompare(b.id),
  );
}

/** Catch me up's reads (#3946). See the interface for what each refuses. */
@Injectable()
export class SupabaseChatCatchUpRepository implements IChatCatchUpRepository {
  constructor(
    @Inject(SUPABASE_CLIENT)
    private readonly supabase: FrappSupabaseClient,
  ) {}

  /** A channel's written, undeleted messages, in a chapter channel only. */
  private written(chapterId: string, channelId: string) {
    return this.supabase
      .from('chat_messages')
      .select(COLUMNS, { count: 'exact' })
      .eq('channel_id', channelId)
      .eq('chat_channels.chapter_id', chapterId)
      .in('chat_channels.type', CHAPTER_CHANNEL_TYPES)
      .eq('chat_channels.is_audit_log', false)
      .eq('is_deleted', false)
      .in('kind', WRITTEN_KINDS)
      .neq('content', '');
  }

  /** {@link IChatCatchUpRepository.findRushRootIds}; a stretch here uses it too. */
  async findRushRootIds(
    rootIds: readonly string[],
  ): Promise<ReadonlySet<string>> {
    const rush = new Set<string>();
    // In chunks: a long chat's roots can outgrow one request (`chunkIds`).
    for (const chunk of chunkIds([...new Set(rootIds)])) {
      const { data, error } = await this.supabase
        .from('chat_messages')
        .select('id')
        .in('id', chunk)
        .eq('kind', 'rush');
      if (error) throw new SupabaseQueryError(error);
      for (const row of data ?? []) rush.add(row.id);
    }
    return rush;
  }

  async unreadStart(input: {
    chapterId: string;
    channelId: string;
    userId: string;
    count: number;
    asOf: string;
    blockedUserIds: readonly string[];
  }): Promise<string | null> {
    const others = [input.userId, ...input.blockedUserIds];
    const { data, error } = await this.supabase
      .from('chat_messages')
      .select(
        'created_at, chat_channels!chat_messages_channel_id_fkey!inner(chapter_id, type, is_audit_log)',
      )
      .eq('channel_id', input.channelId)
      .eq('chat_channels.chapter_id', input.chapterId)
      .in('chat_channels.type', CHAPTER_CHANNEL_TYPES)
      .eq('chat_channels.is_audit_log', false)
      .is('thread_root_id', null)
      .eq('is_deleted', false)
      .neq('kind', 'imported')
      .or(`sender_id.is.null,sender_id.not.in.(${others.join(',')})`)
      .lte('created_at', input.asOf)
      .order('created_at', { ascending: false })
      .range(input.count - 1, input.count - 1);
    if (error) throw new SupabaseQueryError(error);
    return data?.[0]?.created_at ?? null;
  }

  readChannelSince(input: {
    chapterId: string;
    channelId: string;
    since: string;
    limit: number;
  }): Promise<CatchUpStretch> {
    return this.readChannelWindow({
      chapterId: input.chapterId,
      channelId: input.channelId,
      from: input.since,
      limit: input.limit,
      keep: 'newest',
    });
  }

  async readChannelWindow(input: {
    chapterId: string;
    channelId: string;
    from?: string;
    before?: string;
    limit: number;
    keep: 'newest' | 'oldest';
  }): Promise<CatchUpStretch> {
    let query = this.written(input.chapterId, input.channelId);
    if (input.from !== undefined) query = query.gte('created_at', input.from);
    if (input.before !== undefined) {
      query = query.lt('created_at', input.before);
    }
    const { data, error, count } = await query
      .order('created_at', { ascending: input.keep === 'oldest' })
      .limit(input.limit);
    if (error) throw new SupabaseQueryError(error);
    const fetched = (data ?? []) as Row[];
    const rush = await this.findRushRootIds([
      ...new Set(
        fetched
          .map((row) => row.thread_root_id)
          .filter((id): id is string => id !== null),
      ),
    ]);
    const rows = fetched.filter(
      (row) => row.thread_root_id === null || !rush.has(row.thread_root_id),
    );
    return {
      messages: oldestFirst(rows.map(toMessage)),
      // The count is of the whole stretch; what was withheld here comes off.
      total: (count ?? fetched.length) - (fetched.length - rows.length),
    };
  }

  async readConversationFrom(input: {
    chapterId: string;
    channelId: string;
    anchorId?: string | null;
    anchorAt?: string | null;
    before?: string;
    limit: number;
  }): Promise<CatchUpStretch> {
    if (input.limit <= 0) return { messages: [], total: 0 };

    // 1. Locate the anchor; use it only when it sits in this channel.
    const located = input.anchorId
      ? await this.locateMessages({
          chapterId: input.chapterId,
          messageIds: [input.anchorId],
        })
      : null;
    const candidate = input.anchorId
      ? (located?.get(input.anchorId) ?? null)
      : null;
    const place =
      candidate && candidate.channel_id === input.channelId ? candidate : null;

    let startAt: string | null;
    if (place && place.thread_root_id !== null) {
      const rootPos = await this.supabase
        .from('chat_messages')
        .select(
          'id, created_at, chat_channels!chat_messages_channel_id_fkey!inner(chapter_id, type, is_audit_log)',
        )
        .eq('channel_id', input.channelId)
        .eq('chat_channels.chapter_id', input.chapterId)
        .in('chat_channels.type', CHAPTER_CHANNEL_TYPES)
        .eq('chat_channels.is_audit_log', false)
        .eq('id', place.thread_root_id)
        .is('thread_root_id', null)
        .maybeSingle();
      if (rootPos.error) throw new SupabaseQueryError(rootPos.error);
      const rootData = rootPos.data as { created_at: string } | null;
      startAt = rootData?.created_at ?? input.anchorAt ?? place.created_at;
    } else if (place) {
      startAt = place.created_at;
    } else {
      startAt = input.anchorAt ?? null;
    }
    if (!startAt) return { messages: [], total: 0 };

    // 2. Read timeline roots from `startAt`, oldest first, including cards and
    // deleted rows so their threads can still be read.
    let rootQuery = this.supabase
      .from('chat_messages')
      .select(`${COLUMNS}, is_deleted`, { count: 'exact' })
      .eq('channel_id', input.channelId)
      .eq('chat_channels.chapter_id', input.chapterId)
      .in('chat_channels.type', CHAPTER_CHANNEL_TYPES)
      .eq('chat_channels.is_audit_log', false)
      .is('thread_root_id', null)
      .gte('created_at', startAt);
    if (input.before !== undefined) {
      rootQuery = rootQuery.lt('created_at', input.before);
    }
    const {
      data: rootData,
      error: rootError,
      count: rootCount,
    } = await rootQuery
      .order('created_at', { ascending: true })
      .order('id', { ascending: true })
      .limit(input.limit);
    if (rootError) throw new SupabaseQueryError(rootError);
    const fetchedRoots = (rootData ?? []) as RootRow[];
    if (fetchedRoots.length === 0) return { messages: [], total: 0 };

    // 3. Drop recruitment candidate card roots and read replies of the rest.
    const rush = await this.findRushRootIds(fetchedRoots.map((row) => row.id));
    const nonRushRoots = fetchedRoots.filter((row) => !rush.has(row.id));
    if (nonRushRoots.length === 0) return { messages: [], total: 0 };

    const replies: Row[] = [];
    let replyTotal = 0;
    for (const chunk of chunkIds(nonRushRoots.map((row) => row.id))) {
      const remaining = input.limit - replies.length;
      if (remaining <= 0) break;
      let replyQuery = this.written(input.chapterId, input.channelId).in(
        'thread_root_id',
        chunk,
      );
      if (input.before !== undefined) {
        replyQuery = replyQuery.lt('created_at', input.before);
      }
      const {
        data: replyData,
        error: replyError,
        count: replyCount,
      } = await replyQuery
        .order('created_at', { ascending: true })
        .order('id', { ascending: true })
        .limit(remaining);
      if (replyError) throw new SupabaseQueryError(replyError);
      const batch = (replyData ?? []) as Row[];
      replies.push(...batch);
      replyTotal += replyCount ?? batch.length;
    }

    // 4. Assemble in conversation order: each written root, then its replies
    // by created_at and id. Drop rows ordered before the located anchor.
    const repliesByRoot = new Map<string, CatchUpMessageRow[]>();
    for (const reply of replies) {
      if (!reply.thread_root_id) continue;
      const list = repliesByRoot.get(reply.thread_root_id) ?? [];
      list.push(toMessage(reply));
      repliesByRoot.set(reply.thread_root_id, list);
    }
    const sortedRoots = [...nonRushRoots].sort(
      (a, b) =>
        Date.parse(a.created_at) - Date.parse(b.created_at) ||
        a.id.localeCompare(b.id),
    );
    const rootOrder = new Map(
      sortedRoots.map((root, index) => [root.id, index]),
    );
    const assembled: CatchUpMessageRow[] = [];
    let writtenRootsCount = 0;
    for (const root of sortedRoots) {
      if (isWrittenRow(root)) {
        writtenRootsCount += 1;
        assembled.push(toMessage(root));
      }
      const threadReplies = repliesByRoot.get(root.id);
      if (threadReplies) {
        assembled.push(...oldestFirst(threadReplies));
      }
    }

    let afterAnchor = assembled;
    let droppedBefore = 0;
    if (place && input.anchorId) {
      const anchorIndex = assembled.findIndex((m) => m.id === input.anchorId);
      if (anchorIndex >= 0) {
        droppedBefore = anchorIndex;
        afterAnchor = assembled.slice(anchorIndex);
      } else {
        const anchorRootId = place.thread_root_id ?? input.anchorId;
        const anchorRootIdx = rootOrder.get(anchorRootId) ?? -1;
        const anchorTime = Date.parse(place.created_at);
        const anchorId = input.anchorId;
        const kept: CatchUpMessageRow[] = [];
        for (const msg of assembled) {
          const msgRootId = msg.thread_root_id ?? msg.id;
          const msgRootIdx = rootOrder.get(msgRootId) ?? -1;
          if (anchorRootIdx >= 0 && msgRootIdx < anchorRootIdx) {
            droppedBefore += 1;
            continue;
          }
          if (msgRootId === anchorRootId) {
            if (place.thread_root_id !== null && msg.thread_root_id === null) {
              droppedBefore += 1;
              continue;
            }
            const msgTime = Date.parse(msg.created_at);
            if (
              msgTime < anchorTime ||
              (msgTime === anchorTime && msg.id.localeCompare(anchorId) < 0)
            ) {
              droppedBefore += 1;
              continue;
            }
          }
          kept.push(msg);
        }
        afterAnchor = kept;
      }
    }

    const messages = afterAnchor.slice(0, input.limit);
    const total = Math.max(
      (rootCount ?? fetchedRoots.length) -
        (fetchedRoots.length - writtenRootsCount) +
        replyTotal -
        droppedBefore,
      messages.length,
    );
    return { messages, total };
  }

  async locateMessage(input: {
    chapterId: string;
    messageId: string;
  }): Promise<CatchUpMessagePlace | null> {
    const found = await this.locateMessages({
      chapterId: input.chapterId,
      messageIds: [input.messageId],
    });
    return found.get(input.messageId) ?? null;
  }

  async locateMessages(input: {
    chapterId: string;
    messageIds: readonly string[];
  }): Promise<Map<string, CatchUpMessagePlace>> {
    const ids = [...new Set(input.messageIds)];
    const rows: Array<CatchUpMessagePlace & { id: string }> = [];
    for (const chunk of chunkIds(ids)) {
      const { data, error } = await this.supabase
        .from('chat_messages')
        .select(
          'id, channel_id, created_at, thread_root_id, chat_channels!chat_messages_channel_id_fkey!inner(chapter_id, type, is_audit_log)',
        )
        .in('id', chunk)
        .eq('chat_channels.chapter_id', input.chapterId)
        .in('chat_channels.type', CHAPTER_CHANNEL_TYPES)
        .eq('chat_channels.is_audit_log', false)
        .eq('is_deleted', false)
        .in('kind', WRITTEN_KINDS)
        .neq('content', '');
      if (error) throw new SupabaseQueryError(error);
      rows.push(
        ...((data ?? []) as unknown as Array<
          CatchUpMessagePlace & { id: string }
        >),
      );
    }
    const rush = await this.findRushRootIds([
      ...new Set(
        rows.flatMap((row) =>
          row.thread_root_id === null ? [] : [row.thread_root_id],
        ),
      ),
    ]);
    return new Map(
      rows
        .filter(
          (row) => row.thread_root_id === null || !rush.has(row.thread_root_id),
        )
        .map((row) => [
          row.id,
          {
            channel_id: row.channel_id,
            created_at: row.created_at,
            thread_root_id: row.thread_root_id,
          },
        ]),
    );
  }

  async readThread(input: {
    chapterId: string;
    channelId: string;
    rootId: string;
    limit: number;
  }): Promise<CatchUpStretch | null> {
    // The thread exists when its first message is a timeline row of this
    // channel, whatever that row is: a thread can hang off a card, or off a
    // message deleted since.
    const root = await this.supabase
      .from('chat_messages')
      .select(`${COLUMNS}, is_deleted`)
      .eq('channel_id', input.channelId)
      .eq('chat_channels.chapter_id', input.chapterId)
      .in('chat_channels.type', CHAPTER_CHANNEL_TYPES)
      .eq('chat_channels.is_audit_log', false)
      .eq('id', input.rootId)
      .is('thread_root_id', null)
      .maybeSingle();
    if (root.error) throw new SupabaseQueryError(root.error);
    if (!root.data) return null;
    const first = root.data as Row & { kind: string; is_deleted: boolean };
    // A thread under a recruitment candidate's card is never summarized.
    if (first.kind === 'rush') return null;
    // Read only when it is conversation, by the rule `written` applies.
    const firstRead =
      !first.is_deleted &&
      (WRITTEN_KINDS as readonly string[]).includes(first.kind) &&
      first.content !== '';

    const replies = await this.written(input.chapterId, input.channelId)
      .eq('thread_root_id', input.rootId)
      .order('created_at', { ascending: false })
      // The first message is always read, so the replies get one fewer.
      .limit(Math.max(input.limit - 1, 0));
    if (replies.error) throw new SupabaseQueryError(replies.error);
    const rows = (replies.data ?? []) as Row[];
    return {
      messages: [
        ...(firstRead ? [toMessage(first)] : []),
        ...oldestFirst(rows.map(toMessage)),
      ],
      total: (firstRead ? 1 : 0) + (replies.count ?? rows.length),
    };
  }
}
