import type { ChatMute } from '../entities/chat-mute.entity';

export const CHAT_MUTE_REPOSITORY = 'CHAT_MUTE_REPOSITORY';

/**
 * Chat mutes (#6334, `spec/behavior/chat/README.md` § Mutes): one row per
 * mute, on one channel or (`channelId` null) on every channel. Every method
 * takes the chapter, which every query filters on beside its keys.
 */
export interface IChatMuteRepository {
  /**
   * A mute that stops the member writing in this channel: one on the channel
   * itself or one on every channel, or `null`. Read by the channel check on
   * a post, a reply or a reaction.
   */
  findApplying(
    chapterId: string,
    channelId: string,
    memberId: string,
  ): Promise<ChatMute | null>;

  /** Every mute the member has, oldest first. */
  listForMember(chapterId: string, memberId: string): Promise<ChatMute[]>;

  /**
   * Mute the member in the channel (`null`: every channel), or replace the
   * reason and the officer on that mute when it is already there (it keeps
   * its `created_at`). `created` is true only for the request whose insert
   * made the row, so two officers muting at once log and push it once.
   */
  upsert(input: {
    chapterId: string;
    channelId: string | null;
    memberId: string;
    reason: string | null;
    mutedBy: string;
  }): Promise<{ mute: ChatMute; created: boolean }>;

  /** Unmute in the channel (`null`: the every-channel mute). `true` when one was there. */
  delete(
    chapterId: string,
    channelId: string | null,
    memberId: string,
  ): Promise<boolean>;
}
