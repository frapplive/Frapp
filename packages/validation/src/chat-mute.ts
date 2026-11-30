/**
 * Chat mutes (#6334, `spec/behavior/chat/README.md` § Mutes): an officer
 * holding `members:mute` stops a member ranked below them from posting,
 * replying or reacting in one channel until an officer unmutes them, as
 * Slack's channel posting restrictions and Telegram's restrict-member do for
 * one conversation. The chapter-wide, timed sibling is a timeout
 * (`./chat-timeout`). The member still reads the channel, and DMs are never
 * muted.
 *
 * The API enforces it (`ChannelAccessService`) and the clients read the same
 * rules from here, so a composer never offers what the server refuses.
 */

import { chatTimeoutApplies } from "./chat-timeout";

/** The longest reason an officer can give. The column's check holds the same. */
export const CHAT_MUTE_REASON_MAX = 200;

/** The code on the API's 403 for a write a mute refuses. */
export const CHAT_MUTED_CODE = "chat.muted";

/**
 * What a member reads when a send or reaction is refused for a mute. The API
 * sends it as the 403's message; the clients match the code and show this
 * same sentence, and the composer's banner names the channel.
 */
export const CHAT_MUTED_REFUSAL =
  "You're muted in this channel, so you can't post or react here.";

/**
 * Whether a channel can carry a mute: a chapter channel, never a DM or group
 * DM. The same channels a timeout reaches.
 */
export function chatMuteApplies(channel: { type?: string | null }): boolean {
  return chatTimeoutApplies(channel);
}
