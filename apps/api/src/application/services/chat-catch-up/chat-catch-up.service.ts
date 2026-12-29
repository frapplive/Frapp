import { Inject, Injectable } from '@nestjs/common';
import { isDirectChannel } from '@repo/validation';
import {
  CHAT_CATCH_UP_REPOSITORY,
  type CatchUpFilesFound,
  type CatchUpMessagePlace,
  type CatchUpMessageRow,
  type CatchUpStretch,
  type IChatCatchUpRepository,
} from '#domain/repositories/chat-catch-up.repository.interface';
import {
  CHAT_MEMBER_BLOCK_REPOSITORY,
  type IChatMemberBlockRepository,
} from '#domain/repositories/chat-moderation.repository.interface';
import type { ChatChannel } from '#domain/entities/chat.entity';
import {
  USER_REPOSITORY,
  type IUserRepository,
} from '#domain/repositories/user.repository.interface';
import type {
  CatchUpChannel,
  CatchUpMessage,
  WithheldMessage,
} from '#domain/utils/chat-catch-up';
import { AiConsentService } from '../ai/ai-consent.service';
import { ChannelAccessService } from '../channel-access.service';

/** The most messages one read of a channel fetches, whoever asks. */
const MAX_MESSAGES = 300;

/** Whose messages are being read, and for whom. */
export interface ChatReader {
  /** From `ChapterGuard`. Never from the request body or a model. */
  chapterId: string;
  /** The reader, from the auth guard. */
  userId: string;
}

/** One stretch {@link ChatCatchUpService.readStretch} is asked for. */
export type ChatStretchRequest =
  /**
   * The thread one message is in or started: its first message and its
   * replies. The message names its own channel.
   */
  | { threadOfMessageId: string; limit: number }
  /**
   * The messages around one message, which names its own channel. A thread
   * reply reads its thread.
   */
  | { aroundMessageId: string; limit: number }
  /** A stretch of a channel between two moments, either optional. */
  | {
      channelId: string;
      from?: string;
      before?: string;
      limit: number;
      /** Which end of a longer stretch is read. Default the newest. */
      keep?: 'newest' | 'oldest';
    };

/** A stretch as a reader may be given it: no summary, no model call. */
export interface ChatStretchRead {
  channel: { id: string; name: string };
  /** Oldest first: only authors who said yes, the reader's blocks left out. */
  messages: CatchUpMessage[];
  /** Messages left out because their authors have not said yes. A count. */
  leftOut: number;
  /**
   * Those same messages, for a caller that reads overlapping stretches and
   * must count each once. Never their text or author: what a model may be
   * told of them is how many, why in kind and on which days (`withheldNote`,
   * #8000).
   */
  withheld: WithheldMessage[];
  /** Messages of the stretch that were past `limit` and not read. */
  notRead: number;
  /** The chapter has channel messages switched off for AI: nothing is read. */
  chatOff: boolean;
}

/**
 * The one reader of chat for a model (#3946, #4900): Catch me up's summary
 * (`AwaySummaryService`) and Ask's tools both read channels through here, so
 * there is one copy of whose messages may be read. No model is called,
 * nothing is written, no read marker moves, and no message or name is
 * logged.
 *
 * Each rule is here, in the product, not in a prompt
 * (`frapp-internal/security/ai-injection-controls.mdx` C1 to C8):
 *
 * - **The reader can open the channel.** The timeline's own check
 *   (`ChannelAccessService`), in the chapter the request's guard resolved. A
 *   direct message, a group DM and the audit-log channel are refused here,
 *   and again by the read itself.
 * - **The chapter turned chat on.** With the president's chat switch off, no
 *   member's messages may be read.
 * - **Only messages whose authors said yes.** `chatAuthorsWhoSaidYes`, the
 *   rule the chat index applies: everyone else's messages are left out and
 *   counted, never named. An imported message nobody linked to a member has
 *   no author to have said yes. A member the reader blocked is left out and
 *   not counted, since a count that moved when the reader blocked someone
 *   would say who.
 */
@Injectable()
export class ChatCatchUpService {
  constructor(
    private readonly channels: ChannelAccessService,
    private readonly consent: AiConsentService,
    @Inject(CHAT_CATCH_UP_REPOSITORY)
    private readonly stretches: IChatCatchUpRepository,
    @Inject(CHAT_MEMBER_BLOCK_REPOSITORY)
    private readonly blocks: Pick<
      IChatMemberBlockRepository,
      'findBlockedUserIds'
    >,
    @Inject(USER_REPOSITORY)
    private readonly users: Pick<IUserRepository, 'findDisplayIdentitiesByIds'>,
  ) {}

  /**
   * What is new in several channels at once, for the summary of a member's
   * time away: the newest `limit` messages of each from its own moment on,
   * thread replies included. Null while the chapter has chat off for AI.
   *
   * The caller has checked that the reader can open each channel; the read
   * itself still refuses a direct message, a group DM and the audit log.
   */
  async readNew(
    reader: ChatReader,
    channels: readonly { id: string; name: string; from: string }[],
    limit: number,
  ): Promise<{ channels: CatchUpChannel[]; readerName: string } | null> {
    if (
      !(await this.consent.chapterSwitchOn(reader.chapterId, 'chat_source'))
    ) {
      return null;
    }
    const stretches = await Promise.all(
      channels.map(({ id, from }) =>
        this.stretches.readChannelWindow({
          chapterId: reader.chapterId,
          channelId: id,
          from,
          limit,
          keep: 'newest',
        }),
      ),
    );
    const readable = await this.readable(
      reader,
      stretches.flatMap((stretch) => stretch.messages),
    );
    const byId = new Map(readable.messages.map((m) => [m.id, m]));
    return {
      readerName: readable.readerName,
      channels: channels.map(({ id, name }, index) => ({
        id,
        name,
        messages: stretches[index].messages.flatMap(
          (row) => byId.get(row.id) ?? [],
        ),
      })),
    };
  }

  /**
   * A stretch of a channel as its messages, for a reader that is not a
   * summary: Ask's tools read a channel through here (#4900).
   *
   * Null when there is nothing this reader may be told about: a channel that
   * is not there, is another chapter's, is one they cannot open, or is a
   * direct message, group DM or the audit log; a message or thread that is
   * not there or sits under a recruitment candidate's card. One answer for
   * all of them, so the read is never a way to learn that a channel or a
   * message exists.
   *
   * The caller owns the consent check for its own model call (the gateway
   * makes it). The chapter's chat switch is read here, because with it off
   * no member's messages may reach any model.
   */
  async readStretch(
    reader: ChatReader,
    request: ChatStretchRequest,
  ): Promise<ChatStretchRead | null> {
    const messageId =
      'threadOfMessageId' in request
        ? request.threadOfMessageId
        : 'aroundMessageId' in request
          ? request.aroundMessageId
          : null;
    let channelId: string;
    let place: CatchUpMessagePlace | null = null;
    if (messageId !== null) {
      place = await this.stretches.locateMessage({
        chapterId: reader.chapterId,
        messageId,
      });
      if (!place) return null;
      channelId = place.channel_id;
    } else {
      channelId = (request as { channelId: string }).channelId;
    }

    const opened = await this.openReadableChannel(reader, channelId);
    if (!opened.ok) return opened.early;
    const { base } = opened;

    const scope = { chapterId: reader.chapterId, channelId };
    const limit = Math.min(
      Math.max(Math.trunc(request.limit), 1),
      MAX_MESSAGES,
    );
    let stretch: CatchUpStretch;
    const threadRootId =
      place === null
        ? null
        : 'threadOfMessageId' in request
          ? (place.thread_root_id ?? request.threadOfMessageId)
          : place.thread_root_id;
    if (threadRootId !== null) {
      const thread = await this.stretches.readThread({
        ...scope,
        rootId: threadRootId,
        limit,
        ...(messageId === null ? {} : { including: messageId }),
      });
      if (!thread) return null;
      stretch = thread;
    } else if (place) {
      // The message itself opens the later half, so it is always read, one
      // that is only a file included.
      const before = Math.floor((limit - 1) / 2);
      const [earlier, later] = await Promise.all([
        before > 0
          ? this.stretches.readChannelWindow({
              ...scope,
              before: place.created_at,
              limit: before,
              keep: 'newest',
            })
          : Promise.resolve({ messages: [], total: 0 }),
        this.stretches.readChannelWindow({
          ...scope,
          from: place.created_at,
          limit: limit - before,
          keep: 'oldest',
          ...(messageId === null ? {} : { including: messageId }),
        }),
      ]);
      stretch = {
        messages: [...earlier.messages, ...later.messages],
        // "Around a message" is the stretch asked for; the rest of the
        // channel on either side is not a part of it that went unread.
        total: earlier.messages.length + later.messages.length,
      };
    } else {
      const window = request as Extract<ChatStretchRequest, { keep?: unknown }>;
      stretch = await this.stretches.readChannelWindow({
        ...scope,
        ...(window.from === undefined ? {} : { from: window.from }),
        ...(window.before === undefined ? {} : { before: window.before }),
        limit,
        keep: window.keep ?? 'newest',
      });
    }

    const readable = await this.readable(reader, stretch.messages);
    return {
      ...base,
      messages: readable.messages,
      leftOut: readable.leftOut,
      withheld: readable.withheld,
      notRead: Math.max(stretch.total - stretch.messages.length, 0),
      chatOff: false,
    };
  }

  /**
   * A conversation in the order it was indexed (#8400): oldest root first,
   * each thread's replies right after their root, checked live for channel
   * access, chat switch, consent, and blocks. Trimming to `keep` happens
   * after filtering so withheld or blocked rows do not consume the budget.
   */
  async readConversation(
    reader: ChatReader,
    request: {
      channelId: string;
      anchorId?: string | null;
      anchorAt?: string | null;
      before?: string;
      keep: number;
      readLimit: number;
    },
  ): Promise<ChatStretchRead | null> {
    const opened = await this.openReadableChannel(reader, request.channelId);
    if (!opened.ok) return opened.early;
    const { base } = opened;

    const limit = Math.min(
      Math.max(Math.trunc(request.readLimit), 1),
      MAX_MESSAGES,
    );
    const keep = Math.max(Math.trunc(request.keep), 1);
    const stretch = await this.stretches.readConversationFrom({
      chapterId: reader.chapterId,
      channelId: request.channelId,
      ...(request.anchorId === undefined ? {} : { anchorId: request.anchorId }),
      ...(request.anchorAt === undefined ? {} : { anchorAt: request.anchorAt }),
      ...(request.before === undefined ? {} : { before: request.before }),
      limit,
    });

    const readable = await this.readable(reader, stretch.messages);
    const readableById = new Map(
      readable.messages.map((message) => [message.id, message]),
    );
    const withheldById = new Map(
      readable.withheld.map((message) => [message.id, message]),
    );
    const messages: CatchUpMessage[] = [];
    const withheld: WithheldMessage[] = [];
    let walked = 0;
    for (const row of stretch.messages) {
      if (messages.length >= keep) break;
      walked += 1;
      const kept = readableById.get(row.id);
      if (kept) {
        messages.push(kept);
        continue;
      }
      const held = withheldById.get(row.id);
      if (held) {
        withheld.push(held);
      }
    }
    return {
      ...base,
      messages,
      leftOut: withheld.length,
      withheld,
      notRead: Math.max(stretch.total - walked, 0),
      chatOff: false,
    };
  }

  /**
   * Shared opening checks for model reads ({@link readStretch} and
   * {@link readConversation}): channel access (refusing DM, group DM and
   * audit log) and the chapter's chat switch.
   */
  private async openReadableChannel(
    reader: ChatReader,
    channelId: string,
  ): Promise<
    | { ok: true; base: { channel: { id: string; name: string } } }
    | { ok: false; early: ChatStretchRead | null }
  > {
    const channel = await this.openChannel(reader, channelId);
    if (!channel) return { ok: false, early: null };
    const base = { channel: { id: channel.id, name: channel.name } };
    if (
      !(await this.consent.chapterSwitchOn(reader.chapterId, 'chat_source'))
    ) {
      return {
        ok: false,
        early: {
          ...base,
          messages: [],
          leftOut: 0,
          withheld: [],
          notRead: 0,
          chatOff: true,
        },
      };
    }
    return { ok: true, base };
  }

  /**
   * The author rule for messages a caller already holds (#4900): a search's hits,
   * from channels the caller has checked this reader can open. Which of
   * them a model may be shown, by the same rule as a stretch, with the
   * author's name. A reply under a recruitment candidate's card is dropped
   * here, as a stretch's read drops it, and is not counted as left out.
   *
   * With the chapter's chat switch off nothing is read and nothing is
   * counted as left out, as in {@link readStretch}: `chatOff` says why, so
   * the caller does not tell the member their chaptermates have not agreed.
   */
  async readableAmong(
    reader: ChatReader,
    rows: readonly CatchUpMessageRow[],
  ): Promise<{
    messages: CatchUpMessage[];
    leftOut: number;
    withheld: WithheldMessage[];
    chatOff: boolean;
  }> {
    if (
      !(await this.consent.chapterSwitchOn(reader.chapterId, 'chat_source'))
    ) {
      return { messages: [], leftOut: 0, withheld: [], chatOff: true };
    }
    // A reply under a recruitment candidate's card is talk about a
    // prospect, which no model reads (`spec/behavior/ai.md`): the stretch
    // reads leave it out in the repository, and this read of rows a caller
    // found itself must too, so a search can return thread replies (#5180).
    const rush = await this.stretches.findRushRootIds([
      ...new Set(
        rows.flatMap((row) => (row.thread_root_id ? [row.thread_root_id] : [])),
      ),
    ]);
    const kept = rows.filter(
      (row) => row.thread_root_id === null || !rush.has(row.thread_root_id),
    );
    if (kept.length === 0) {
      return { messages: [], leftOut: 0, withheld: [], chatOff: false };
    }
    const { messages, leftOut, withheld } = await this.readable(reader, kept);
    return { messages, leftOut, withheld, chatOff: false };
  }

  /**
   * The messages of these channels that carry a file whose name holds one of
   * `words`, or the newest that carry one, and whether there were more than
   * `limit` (#9330). The rows as stored: the caller has checked this reader
   * can open each channel, and gives a model only what {@link readableAmong}
   * lets through.
   */
  async findFiles(
    reader: ChatReader,
    channelIds: readonly string[],
    words: readonly string[],
    limit: number,
  ): Promise<CatchUpFilesFound> {
    return this.stretches.findFileMessages({
      chapterId: reader.chapterId,
      channelIds,
      words,
      limit,
    });
  }

  /** The same messages, each with the names of its files (#9330). */
  async withFiles<T extends CatchUpMessage>(
    reader: ChatReader,
    messages: readonly T[],
  ): Promise<T[]> {
    if (messages.length === 0) return [];
    const names = await this.stretches.fileNames({
      chapterId: reader.chapterId,
      messageIds: messages.map((message) => message.id),
    });
    return messages.map((message) => {
      const files = names.get(message.id);
      return files ? { ...message, files } : message;
    });
  }

  /**
   * The access check without the throw: the channel when this reader can open it and
   * it is one a model may read, otherwise null.
   */
  private async openChannel(
    reader: ChatReader,
    channelId: string,
  ): Promise<ChatChannel | null> {
    const channel = await this.channels.readable(
      channelId,
      reader.chapterId,
      reader.userId,
    );
    if (!channel) return null;
    return isDirectChannel(channel) || channel.is_audit_log ? null : channel;
  }

  /** Whose of these messages a model may read, and how many it may not. */
  private async readable(
    input: ChatReader,
    rows: readonly CatchUpMessageRow[],
  ): Promise<{
    messages: CatchUpMessage[];
    leftOut: number;
    withheld: WithheldMessage[];
    readerName: string;
  }> {
    const authors = [
      ...new Set(rows.flatMap((row) => (row.sender_id ? [row.sender_id] : []))),
    ];
    // A block list that cannot be read is not an empty block list: an error
    // here fails the request rather than summarizing a blocked member.
    const [yes, blockedIds, identities] = await Promise.all([
      this.consent.chatAuthorsWhoSaidYes(input.chapterId, authors),
      this.blocks.findBlockedUserIds(input.chapterId, input.userId),
      this.users.findDisplayIdentitiesByIds([
        ...new Set([...authors, input.userId]),
      ]),
    ]);
    const blockedSet = new Set(blockedIds);
    const names = new Map(
      identities.map((identity) => [identity.id, identity.display_name]),
    );
    const messages: CatchUpMessage[] = [];
    const withheld: WithheldMessage[] = [];
    for (const row of rows) {
      if (row.sender_id !== null && blockedSet.has(row.sender_id)) {
        continue;
      }
      if (row.sender_id === null || !yes.has(row.sender_id)) {
        withheld.push({
          id: row.id,
          senderId: row.sender_id,
          createdAt: row.created_at,
        });
        continue;
      }
      messages.push({
        id: row.id,
        senderId: row.sender_id,
        senderName: names.get(row.sender_id) ?? '',
        content: row.content,
        createdAt: row.created_at,
        threadRootId: row.thread_root_id,
        ...(row.kind === undefined ? {} : { kind: row.kind }),
        // The reader's own message never addresses them, though their own
        // `@here` stores them in `mentions` (2026-11-13).
        mentionsReader:
          row.sender_id !== input.userId &&
          (row.mentions?.includes(input.userId) ?? false),
      });
    }
    return {
      messages,
      leftOut: withheld.length,
      withheld,
      readerName: names.get(input.userId) ?? '',
    };
  }
}
