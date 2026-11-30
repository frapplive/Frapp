import type { ChatChannelMute } from '../entities/chat-channel-mute.entity';

export const CHAT_CHANNEL_MUTE_REPOSITORY = 'CHAT_CHANNEL_MUTE_REPOSITORY';

/**
 * Chat mutes (#6334, `spec/behavior/chat/README.md` § Mutes): one row per
 * member muted in one channel. Every method takes the chapter, which every
 * query filters on beside its keys.
 */
export interface IChatChannelMuteRepository {
  /**
   * The member's mute in this channel, or `null`. Read by the channel check
   * on a post, a reply or a reaction, by the table's primary key.
   */
  find(
    chapterId: string,
    channelId: string,
    memberId: string,
  ): Promise<ChatChannelMute | null>;

  /** Every channel the member is muted in, oldest first. */
  listForMember(
    chapterId: string,
    memberId: string,
  ): Promise<ChatChannelMute[]>;

  /**
   * Mute the member in the channel, or replace the reason and the officer on
   * a mute already there (it keeps its `created_at`). `created` is true only
   * for the request whose insert made the row, so two officers muting at
   * once log and push it once.
   */
  upsert(input: {
    chapterId: string;
    channelId: string;
    memberId: string;
    reason: string | null;
    mutedBy: string;
  }): Promise<{ mute: ChatChannelMute; created: boolean }>;

  /** Unmute. `true` when a mute was there to delete. */
  delete(
    chapterId: string,
    channelId: string,
    memberId: string,
  ): Promise<boolean>;
}
