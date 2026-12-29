import { Inject, Injectable } from '@nestjs/common';
import { documentFileKind } from '@repo/validation';
import type {
  CatchUpFileMessageRow,
  CatchUpFilesFound,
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

/** A file, the message it is on, and that message's channel, all required. */
const FILE_COLUMNS =
  'filename, content_type, storage_path, message:chat_messages!chat_message_attachments_message_id_fkey!inner(id, channel_id, sender_id, content, created_at, thread_root_id, mentions, kind, is_deleted), chat_channels!inner(chapter_id, type, is_audit_log)';

interface FileRow {
  filename: string;
  content_type: string | null;
  storage_path: string;
  message: CatchUpMessageRow & { channel_id: string };
}

/** How a video or a voice message is named, for one stored with no type. */
const VIDEO_OR_AUDIO_NAME =
  /\.(mp4|m4v|mov|webm|avi|mkv|3gp|mp3|m4a|aac|wav|ogg|oga|opus|flac|amr|caf)$/i;

/** A photo, a video or a voice message: its name says nothing about it. */
function isMedia(file: Omit<FileRow, 'message'>): boolean {
  return (
    /^(image|video|audio)\//i.test(file.content_type ?? '') ||
    documentFileKind(file) === 'image' ||
    VIDEO_OR_AUDIO_NAME.test(file.filename)
  );
}

/**
 * A word as `ilike` looks for it anywhere in a name. Whatever isn't a letter
 * or a digit matches any one character, so nothing typed can end the filter
 * or widen it, and "w-9" still finds "W-9.pdf".
 */
function anywhere(word: string): string {
  return `%${word.replace(/[^\p{L}\p{N}]/gu, '_')}%`;
}

interface Row extends CatchUpMessageRow {
  chat_channels?: unknown;
}

interface RootRow extends Row {
  is_deleted: boolean;
}

/** What says a message with no words still holds something: its files. */
interface WithAttachments {
  chat_message_attachments?: readonly unknown[];
}
const ATTACHMENT_IDS =
  'chat_message_attachments!chat_message_attachments_message_id_fkey(id)';

function holdsSomething(row: { content: string } & WithAttachments): boolean {
  return row.content !== '' || (row.chat_message_attachments?.length ?? 0) > 0;
}

function isMembersRow(row: RootRow): boolean {
  return (
    !row.is_deleted &&
    row.kind !== undefined &&
    (WRITTEN_KINDS as readonly string[]).includes(row.kind)
  );
}

function isWrittenRow(row: RootRow): boolean {
  return isMembersRow(row) && row.content !== '';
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

/** The chat a model may be given (#3946). See the interface for what each refuses. */
@Injectable()
export class SupabaseChatCatchUpRepository implements IChatCatchUpRepository {
  constructor(
    @Inject(SUPABASE_CLIENT)
    private readonly supabase: FrappSupabaseClient,
  ) {}

  /**
   * A channel's written, undeleted messages, in a chapter channel only.
   * `including` is the message the caller asked about, kept when it is only a
   * file.
   */
  private written(
    chapterId: string,
    channelId: string,
    options: { count?: boolean; including?: string } = {},
  ) {
    const { count = true, including } = options;
    const base = count
      ? this.supabase.from('chat_messages').select(COLUMNS, { count: 'exact' })
      : this.supabase.from('chat_messages').select(COLUMNS);
    const inChannel = base
      .eq('channel_id', channelId)
      .eq('chat_channels.chapter_id', chapterId)
      .in('chat_channels.type', CHAPTER_CHANNEL_TYPES)
      .eq('chat_channels.is_audit_log', false)
      .eq('is_deleted', false)
      .in('kind', WRITTEN_KINDS);
    return including === undefined
      ? inChannel.neq('content', '')
      : inChannel.or(`content.neq.,id.eq.${including}`);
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

  async readChannelWindow(input: {
    chapterId: string;
    channelId: string;
    from?: string;
    before?: string;
    limit: number;
    keep: 'newest' | 'oldest';
    including?: string;
  }): Promise<CatchUpStretch> {
    let query = this.written(input.chapterId, input.channelId, {
      including: input.including,
    });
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
      .select(`${COLUMNS}, is_deleted`)
      .eq('channel_id', input.channelId)
      .eq('chat_channels.chapter_id', input.chapterId)
      .in('chat_channels.type', CHAPTER_CHANNEL_TYPES)
      .eq('chat_channels.is_audit_log', false)
      .is('thread_root_id', null)
      .gte('created_at', startAt);
    if (input.before !== undefined) {
      rootQuery = rootQuery.lt('created_at', input.before);
    }
    const { data: rootData, error: rootError } = await rootQuery
      .order('created_at', { ascending: true })
      .order('id', { ascending: true })
      .limit(input.limit);
    if (rootError) throw new SupabaseQueryError(rootError);
    const fetchedRoots = (rootData ?? []) as RootRow[];

    // 3. Drop recruitment candidate card roots in memory (kind is already selected).
    const sortedRoots = fetchedRoots
      .filter((row) => row.kind !== 'rush')
      .sort(
        (a, b) =>
          Date.parse(a.created_at) - Date.parse(b.created_at) ||
          a.id.localeCompare(b.id),
      );

    // 4. Read the anchor's own thread first in its own bounded query so rows
    // ordered before the anchor (or replies on later roots) never spend the cap.
    const assembled: CatchUpMessageRow[] = [];
    let laterRoots: RootRow[];

    if (place && input.anchorId && place.thread_root_id !== null) {
      const anchorRootId = place.thread_root_id;
      const anchorRootIdx = sortedRoots.findIndex(
        (row) => row.id === anchorRootId,
      );
      laterRoots =
        anchorRootIdx >= 0 ? sortedRoots.slice(anchorRootIdx + 1) : sortedRoots;

      let anchorReplyQuery = this.written(input.chapterId, input.channelId, {
        count: false,
      })
        .eq('thread_root_id', anchorRootId)
        .gte('created_at', place.created_at);
      if (input.before !== undefined) {
        anchorReplyQuery = anchorReplyQuery.lt('created_at', input.before);
      }
      const { data: anchorReplyData, error: anchorReplyError } =
        await anchorReplyQuery
          .order('created_at', { ascending: true })
          .order('id', { ascending: true })
          .limit(input.limit);
      if (anchorReplyError) throw new SupabaseQueryError(anchorReplyError);
      const anchorTime = Date.parse(place.created_at);
      const anchorId = input.anchorId;
      assembled.push(
        ...oldestFirst(
          ((anchorReplyData ?? []) as Row[]).map(toMessage).filter((msg) => {
            const msgTime = Date.parse(msg.created_at);
            return (
              msgTime > anchorTime ||
              (msgTime === anchorTime && msg.id.localeCompare(anchorId) >= 0)
            );
          }),
        ),
      );
    } else {
      const anchorIdx =
        place && input.anchorId
          ? sortedRoots.findIndex((row) => row.id === input.anchorId)
          : -1;
      const activeRoots =
        anchorIdx > 0 ? sortedRoots.slice(anchorIdx) : sortedRoots;
      if (activeRoots.length === 0) return { messages: [], total: 0 };
      const [firstRoot, ...restRoots] = activeRoots;
      laterRoots = restRoots;

      if (isWrittenRow(firstRoot)) {
        assembled.push(toMessage(firstRoot));
      }
      const firstRemaining = input.limit - assembled.length;
      if (firstRemaining > 0) {
        let firstReplyQuery = this.written(input.chapterId, input.channelId, {
          count: false,
        }).eq('thread_root_id', firstRoot.id);
        if (input.before !== undefined) {
          firstReplyQuery = firstReplyQuery.lt('created_at', input.before);
        }
        const { data: firstReplyData, error: firstReplyError } =
          await firstReplyQuery
            .order('created_at', { ascending: true })
            .order('id', { ascending: true })
            .limit(firstRemaining);
        if (firstReplyError) throw new SupabaseQueryError(firstReplyError);
        assembled.push(
          ...oldestFirst(((firstReplyData ?? []) as Row[]).map(toMessage)),
        );
      }
    }

    // 5. Fill any remaining budget with later roots and their replies in
    // conversation order.
    const remaining = input.limit - assembled.length;
    if (remaining > 0 && laterRoots.length > 0) {
      const laterReplies: Row[] = [];
      for (const chunk of chunkIds(laterRoots.map((row) => row.id))) {
        const left = remaining - laterReplies.length;
        if (left <= 0) break;
        let replyQuery = this.written(input.chapterId, input.channelId, {
          count: false,
        }).in('thread_root_id', chunk);
        if (input.before !== undefined) {
          replyQuery = replyQuery.lt('created_at', input.before);
        }
        const { data: replyData, error: replyError } = await replyQuery
          .order('created_at', { ascending: true })
          .order('id', { ascending: true })
          .limit(left);
        if (replyError) throw new SupabaseQueryError(replyError);
        laterReplies.push(...((replyData ?? []) as Row[]));
      }
      const repliesByRoot = new Map<string, CatchUpMessageRow[]>();
      for (const reply of laterReplies) {
        if (!reply.thread_root_id) continue;
        const list = repliesByRoot.get(reply.thread_root_id) ?? [];
        list.push(toMessage(reply));
        repliesByRoot.set(reply.thread_root_id, list);
      }
      for (const root of laterRoots) {
        if (isWrittenRow(root)) {
          assembled.push(toMessage(root));
        }
        const threadReplies = repliesByRoot.get(root.id);
        if (threadReplies) {
          assembled.push(...oldestFirst(threadReplies));
        }
      }
    }

    const messages = assembled.slice(0, input.limit);
    return { messages, total: assembled.length };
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
          `id, channel_id, created_at, thread_root_id, content, ${ATTACHMENT_IDS}, chat_channels!chat_messages_channel_id_fkey!inner(chapter_id, type, is_audit_log)`,
        )
        .in('id', chunk)
        .eq('chat_channels.chapter_id', input.chapterId)
        .in('chat_channels.type', CHAPTER_CHANNEL_TYPES)
        .eq('chat_channels.is_audit_log', false)
        .eq('is_deleted', false)
        .in('kind', WRITTEN_KINDS);
      if (error) throw new SupabaseQueryError(error);
      rows.push(
        ...(
          (data ?? []) as unknown as Array<
            CatchUpMessagePlace &
              WithAttachments & { id: string; content: string }
          >
        ).filter(holdsSomething),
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

  /** Files on written, undeleted messages, in a chapter channel only. */
  private files(chapterId: string) {
    return this.supabase
      .from('chat_message_attachments')
      .select(FILE_COLUMNS)
      .eq('chat_channels.chapter_id', chapterId)
      .in('chat_channels.type', CHAPTER_CHANNEL_TYPES)
      .eq('chat_channels.is_audit_log', false)
      .eq('message.is_deleted', false)
      .in('message.kind', WRITTEN_KINDS);
  }

  async findFileMessages(input: {
    chapterId: string;
    channelIds: readonly string[];
    words: readonly string[];
    limit: number;
  }): Promise<CatchUpFilesFound> {
    // The files with the whole name are read on their own: a busy chapter
    // posts more files that share one common word ("2026") than one read
    // takes, and an older one with every word would be past the end of it.
    const [whole, any] = await Promise.all([
      input.words.length > 1 ? this.filesNamed(input, 'all') : null,
      this.filesNamed(input, 'any'),
    ]);
    const byMessage = new Map<string, CatchUpFileMessageRow>();
    for (const row of [...(whole?.rows ?? []), ...any.rows]) {
      if (isMedia(row)) continue;
      const { message } = row;
      const found = byMessage.get(message.id);
      if (!found) {
        byMessage.set(message.id, {
          ...toMessage(message),
          channel_id: message.channel_id,
          files: [row.filename],
        });
      } else if (!found.files.includes(row.filename)) {
        found.files.push(row.filename);
      }
    }
    return { messages: [...byMessage.values()], cut: any.cut };
  }

  /** The newest `limit` files whose name holds every word, or any of them. */
  private async filesNamed(
    input: {
      chapterId: string;
      channelIds: readonly string[];
      words: readonly string[];
      limit: number;
    },
    match: 'all' | 'any',
  ): Promise<{ rows: FileRow[]; cut: boolean }> {
    // In chunks: a member of an imported chapter can open hundreds of
    // channels, and one `in` list that long is a 414 (`chunkIds`).
    const pages = await Promise.all(
      chunkIds(input.channelIds).map(async (channelIds) => {
        let query = this.files(input.chapterId).in('channel_id', channelIds);
        // Photos outnumber files, and would fill the limit. A file imported
        // with no type stays, and `isMedia` reads its name.
        for (const media of ['image', 'video', 'audio']) {
          query = query.or(
            `content_type.is.null,content_type.not.ilike.${media}/%`,
          );
        }
        if (match === 'all') {
          for (const word of input.words) {
            query = query.ilike('filename', anywhere(word));
          }
        } else if (input.words.length > 0) {
          query = query.or(
            input.words
              .map((word) => `filename.ilike.${anywhere(word)}`)
              .join(','),
          );
        }
        const { data, error } = await query
          // By when it was posted: an imported file's own row is as new as
          // the import.
          .order('message(created_at)', { ascending: false })
          // One more than is kept says whether there were more.
          .limit(input.limit + 1);
        if (error) throw new SupabaseQueryError(error);
        return (data ?? []) as unknown as FileRow[];
      }),
    );
    const rows = pages
      .flat()
      .sort(
        (a, b) =>
          Date.parse(b.message.created_at) - Date.parse(a.message.created_at),
      );
    return {
      rows: rows.slice(0, input.limit),
      cut: rows.length > input.limit,
    };
  }

  async fileNames(input: {
    chapterId: string;
    messageIds: readonly string[];
  }): Promise<Map<string, string[]>> {
    const names = new Map<string, string[]>();
    for (const chunk of chunkIds([...new Set(input.messageIds)])) {
      const { data, error } = await this.files(input.chapterId)
        .in('message_id', chunk)
        .order('created_at', { ascending: true });
      if (error) throw new SupabaseQueryError(error);
      for (const row of (data ?? []) as unknown as FileRow[]) {
        if (isMedia(row)) continue;
        const { id } = row.message;
        names.set(id, [...(names.get(id) ?? []), row.filename]);
      }
    }
    return names;
  }

  async readThread(input: {
    chapterId: string;
    channelId: string;
    rootId: string;
    limit: number;
    including?: string;
  }): Promise<CatchUpStretch | null> {
    // The thread exists when its first message is a timeline row of this
    // channel, whatever that row is: a thread can hang off a card, or off a
    // message deleted since.
    const root = await this.supabase
      .from('chat_messages')
      .select(`${COLUMNS}, is_deleted, ${ATTACHMENT_IDS}`)
      .eq('channel_id', input.channelId)
      .eq('chat_channels.chapter_id', input.chapterId)
      .in('chat_channels.type', CHAPTER_CHANNEL_TYPES)
      .eq('chat_channels.is_audit_log', false)
      .eq('id', input.rootId)
      .is('thread_root_id', null)
      .maybeSingle();
    if (root.error) throw new SupabaseQueryError(root.error);
    if (!root.data) return null;
    const first = root.data as unknown as RootRow & WithAttachments;
    // A thread under a recruitment candidate's card is never summarized.
    if (first.kind === 'rush') return null;
    // Read only when a member posted it. One that is only a file is read too:
    // it is what the thread is about.
    const firstRead = isMembersRow(first) && holdsSomething(first);

    const replies = await this.written(input.chapterId, input.channelId, {
      including: input.including,
    })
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
