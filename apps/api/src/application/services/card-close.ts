import type { ChatMessage } from '#domain/entities/chat.entity';
import type { IChatMessageRepository } from '#domain/repositories/chat.repository.interface';
import type { ChannelAccessService } from './channel-access.service';
import {
  InvalidInputError,
  NotAllowedError,
  NotFoundError,
} from '#domain/errors/domain-error';

/** A card's refusals, in its own words. */
export interface OrganizerCardCopy {
  deleted: string;
  forbidden: string;
  malformed: string;
}

/**
 * The checks every organizer action on a chat card shares: Close on a
 * sign-up, form or Find a time card (`ChatCardService.closeCard`) and Schedule on
 * a Find a time card (`ChatFindTimeService.schedule`, #6335). The message is
 * in a channel the caller can `close` in (read access, with archive and the
 * audit log refusing it, but not who can post, so an organizer who lost post
 * rights can still finish what they started); `copyFor` knows its kind; it
 * isn't deleted; the caller posted it or `canModerate` (asked only then);
 * and its payload is an object. One copy, so who may act on a card can't
 * drift between Close and Schedule.
 */
export async function loadOrganizedCard(
  deps: {
    messageRepo: Pick<IChatMessageRepository, 'findById'>;
    channelAccess: Pick<ChannelAccessService, 'assertChannelAccess'>;
  },
  input: {
    messageId: string;
    chapterId: string;
    userId: string;
    copyFor: (kind: string | null | undefined) => OrganizerCardCopy | null;
    notThisKind: string;
    canModerate: () => Promise<boolean>;
  },
): Promise<{
  message: ChatMessage;
  payload: Record<string, unknown>;
  copy: OrganizerCardCopy;
}> {
  const message = await deps.messageRepo.findById(input.messageId);
  if (!message) throw new NotFoundError('Message not found');
  await deps.channelAccess.assertChannelAccess(
    message.channel_id,
    input.chapterId,
    input.userId,
    'close',
  );
  const copy = input.copyFor(message.kind);
  if (!copy) throw new InvalidInputError(input.notThisKind);
  if (message.is_deleted) throw new InvalidInputError(copy.deleted);
  if (message.sender_id !== input.userId && !(await input.canModerate())) {
    throw new NotAllowedError(copy.forbidden);
  }
  const payload = message.payload;
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new InvalidInputError(copy.malformed);
  }
  return { message, payload: payload as Record<string, unknown>, copy };
}

/**
 * Stamp a chat card closed early (`closed_at` / `closed_by` on its payload):
 * a poll card (`PollService`, #3794), or a sign-up, form or Find a time card
 * (`ChatCardService`, #3926, #6335). Each caller has already decided who may
 * close it and that it is still open; this is the write they share. `write`
 * is the repository update to use: `updateIfLive`, or for a Find a time card
 * `updateIfLiveAndUnended`, so a close read before a Schedule or its ending
 * landed can't erase the event that linked.
 *
 * Only while the card is live: `payload` was read before this write, and a
 * delete landing in between cleared it (#1575). An unconditional update would
 * put the removed card back on the tombstone, so a lost race is refused with
 * `deletedMessage`.
 */
export async function stampCardClosed(
  messageRepo: Pick<IChatMessageRepository, 'updateIfLive'>,
  message: Pick<ChatMessage, 'id'>,
  payload: Record<string, unknown>,
  userId: string,
  deletedMessage: string,
  write: (
    id: string,
    data: Partial<ChatMessage>,
  ) => Promise<ChatMessage | null> = (id, data) =>
    messageRepo.updateIfLive(id, data),
): Promise<ChatMessage> {
  const closed = await write(message.id, {
    payload: {
      ...payload,
      closed_at: new Date().toISOString(),
      closed_by: userId,
    },
  });
  if (!closed) throw new InvalidInputError(deletedMessage);
  return closed;
}
