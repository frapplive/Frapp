import type { Logger } from '@nestjs/common';
import type { ChatMessage } from '#domain/entities/chat.entity';
import type { Notification } from '#domain/entities/notification.entity';
import type { ChatChannelReader } from '#domain/entities/shared-conversation.entity';
import type { IChapterRepository } from '#domain/repositories/chapter.repository.interface';
import type { IChatMessageRepository } from '#domain/repositories/chat.repository.interface';
import type { ISharedConversationRepository } from '#domain/repositories/shared-conversation.repository.interface';
import { messageBegan, readsSince } from '#domain/utils/channel-access';
import { reportCaughtFailure } from '../../infrastructure/observability/report-caught-failure';

/**
 * What a notification about a conversation between chapters
 * (`spec/behavior/chat/between-chapters.md`) carries in its `data`. `between`
 * keeps the push off a phone that can't open one, and makes the bell ask, each
 * time it is read, whether its reader still has a place there. `direct` and
 * `group` do the first of those for a conversation of two people and for a
 * group, which an app that opens a council's channels may not know. The list
 * knows people by their own chapter's roster, so the sender's name goes with
 * it.
 */
export function betweenNotice(
  channel: { type: string },
  senderName: string | null | undefined,
): Record<string, unknown> {
  return {
    between: true,
    ...(channel.type === 'SHARED_DM' ? { direct: true } : {}),
    ...(channel.type === 'SHARED_GROUP' ? { group: true } : {}),
    ...(senderName ? { senderName } : {}),
  };
}

export function isBetweenNotice(notice: Pick<Notification, 'data'>): boolean {
  return notice.data?.between === true;
}

/** The conversation a stored notice opens, or null when it names none. */
export function noticeChannelId(
  notice: Pick<Notification, 'data'>,
): string | null {
  return targetId(notice, 'channelId');
}

/** The request it opens, which is no conversation yet, or null. */
export function noticeRequestId(
  notice: Pick<Notification, 'data'>,
): string | null {
  return targetId(notice, 'requestId');
}

function targetId(
  notice: Pick<Notification, 'data'>,
  key: 'channelId' | 'requestId',
): string | null {
  const id = (notice.data?.target as Record<string, unknown> | undefined)?.[
    key
  ];
  return typeof id === 'string' ? id : null;
}

/**
 * Who may read this message, each with the chapter they speak for. Not
 * everyone in the conversation: a chapter that joined after it was said reads
 * none of it, nor a new reply under it.
 */
export async function sharedMessageReaders(
  shared: Pick<ISharedConversationRepository, 'findReaders'>,
  messages: Pick<IChatMessageRepository, 'findById'>,
  message: Pick<ChatMessage, 'channel_id' | 'created_at' | 'thread_root_id'>,
): Promise<ChatChannelReader[]> {
  const readers = await shared.findReaders(message.channel_id);
  if (readers.every(({ since }) => since === null)) return readers;
  const root = message.thread_root_id
    ? await messages.findById(message.thread_root_id)
    : null;
  const began = messageBegan(message, root);
  return readers.filter(({ since }) => readsSince(since, began));
}

/**
 * "Theo Grant, Kappa Tau": someone from another chapter is named with the
 * chapter they speak for, because nobody there knows them by name alone.
 */
export function nameWithChapter(
  name: string,
  chapter: string | undefined,
): string {
  return chapter ? `${name}, ${chapter}` : name;
}

/** The same with more words after it: "Theo Grant, Kappa Tau, in #presidents". */
export function nameInSentence(
  name: string,
  chapter: string | undefined,
): string {
  return chapter ? `${nameWithChapter(name, chapter)},` : name;
}

/**
 * Chapters' and councils' names by id. A failed read costs the names and never
 * the notification, so it is reported and answers none.
 */
export async function readTenantNames(
  chapters: Pick<IChapterRepository, 'findByIds'>,
  logger: Logger,
  ids: readonly (string | null | undefined)[],
): Promise<Map<string, string>> {
  const asked = [...new Set(ids.filter((id): id is string => !!id))];
  try {
    const found = await chapters.findByIds(asked);
    return new Map(found.map(({ id, name }) => [id, name]));
  } catch (error) {
    reportCaughtFailure(logger, {
      level: 'warning',
      site: 'between-chapters-notice-names',
      message: 'Could not read the chapters to name in a chat notification',
      error,
    });
    return new Map();
  }
}
