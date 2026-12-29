import type { ChatSharedStop } from '../entities/chat-moderation.entity';
import type { SharedChannel } from '../entities/chat.entity';
import type {
  ChatChannelReader,
  SharedConversationPeopleRead,
  SharedConversationRow,
} from '../entities/shared-conversation.entity';

export const SHARED_CONVERSATION_REPOSITORY = 'SHARED_CONVERSATION_REPOSITORY';

/** A place in a conversation, and whether its holder may write there. */
export interface SharedSeat {
  channel: SharedChannel;
  /** Frapp's team stopped them: `sharedChannelRefusal`. */
  stopped: boolean;
}

/**
 * Conversations between chapters (`spec/behavior/chat/between-chapters.md`).
 * `chapterId` is always the chapter or council the caller's request names, and
 * a place counts only under the one it speaks for. It is never the council
 * that owns the channel, which each answer names itself.
 */
export interface ISharedConversationRepository {
  /**
   * The caller's places under `chapterId`: in each of `channelIds`, or in every
   * channel when none are named. A channel they have no place in is left out,
   * and so is any id that isn't one of these channels.
   */
  findSeats(
    userId: string,
    chapterId: string,
    channelIds?: readonly string[],
  ): Promise<SharedSeat[]>;
  /** The caller's list under `chapterId`, in no order. */
  findForPerson(
    chapterId: string,
    userId: string,
  ): Promise<SharedConversationRow[]>;
  /**
   * Who is in one, and who wrote what the viewer can still see. Null for a
   * viewer with no place in it. It doesn't ask which chapter they speak for,
   * so the caller checks their place first ({@link findSeats}).
   */
  findPeople(
    channelId: string,
    viewerUserId: string,
  ): Promise<SharedConversationPeopleRead | null>;
  /**
   * Everyone who reads a channel, of any type, each once and with the chapter
   * they read it for: who a push, a mention or an edited notification reaches.
   * No route serves it as it is.
   */
  findReaders(channelId: string): Promise<ChatChannelReader[]>;
  /** The stop on this person now, or null. */
  findStop(userId: string): Promise<Pick<ChatSharedStop, 'until'> | null>;
  /** Stops them, in place of any stop they already have. */
  stop(stop: Omit<ChatSharedStop, 'created_at'>): Promise<void>;
  /** Nothing happens when there is no stop to lift. */
  liftStop(userId: string): Promise<void>;
}
