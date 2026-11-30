/**
 * Chat mutes on the clients (#6334, `spec/behavior/chat/README.md` § Mutes):
 * what the composer's banner says, which message menus offer Mute in
 * #channel or Unmute, and the copy of the mute form. Web and the phone read
 * these, so the two say and offer the same.
 *
 * The rules themselves (the code, the reason's length, which channels a mute
 * reaches) live in `@repo/validation`, which the API enforces from. The rank
 * rule is a timeout's, so a mute menu entry sits beside Time out and opens
 * under the same check.
 */

import { chatMuteApplies } from "@repo/validation";
import { canTimeOutSender } from "./chat-timeout";
import type { ChatMessage } from "./types";

/** One channel a member is muted in, as the API serves it. */
export interface ChatMuteEntry {
  channel_id: string;
  reason: string | null;
}

/** The menu entries, the form's title and its commit, on both apps. */
export const CHAT_MUTE_COPY = {
  action: (channelName: string) => `Mute in #${channelName}`,
  unmute: (channelName: string) => `Unmute in #${channelName}`,
  title: (name: string, channelName: string) =>
    `Mute ${name} in #${channelName}`,
  reason: "Reason",
  reasonPlaceholder: "Optional. They'll see it.",
  commit: "Mute",
  // What the form says about what a mute does, once, under its title.
  effect:
    "They can still read this channel and send DMs, but can't post, reply or react here until you unmute them.",
  unmuteConfirmTitle: (name: string, channelName: string) =>
    `Unmute ${name} in #${channelName}?`,
  unmuteConfirmBody: "They can post and react there again right away.",
  // The profile read says the viewer can't (`viewer_can_mute`).
  outOfReach: "You can only mute members ranked below you.",
  failed: "Couldn't mute them. Try again.",
  unmuteFailed: "Couldn't unmute them. Try again.",
  /**
   * A line on a muted member's profile, per channel, and in the form:
   * `"Muted in #general · Spamming"`, or without the reason when none.
   */
  mutedIn: (channelName: string, reason?: string | null) =>
    `Muted in #${channelName}${reason?.trim() ? ` · ${reason.trim()}` : ""}`,
} as const;

/** The member's mute in `channelId`, or `null`. */
export function muteIn(
  mutes: readonly ChatMuteEntry[] | null | undefined,
  channelId: string | null | undefined,
): ChatMuteEntry | null {
  if (!mutes || !channelId) return null;
  return mutes.find((mute) => mute.channel_id === channelId) ?? null;
}

/**
 * The composer's banner for a member muted in the channel they're in, or
 * `null` when they aren't (or it's a DM, which is never muted). `detail` is
 * the officer's reason, when they gave one.
 */
export function chatMuteNotice(
  mutes: readonly ChatMuteEntry[] | null | undefined,
  channel:
    | { id?: string | null; name?: string | null; type?: string | null }
    | null
    | undefined,
): { title: string; detail: string | null } | null {
  if (!channel || !chatMuteApplies(channel)) return null;
  const mute = muteIn(mutes, channel.id);
  if (!mute) return null;
  const reason = mute.reason?.trim();
  return {
    title: channel.name
      ? `You're muted in #${channel.name}`
      : "You're muted in this channel",
    detail: reason ? `Reason: ${reason}` : null,
  };
}

/**
 * Whether Mute is offered in this conversation at all: the viewer holds
 * `members:mute` (or `*`) and it is a channel, not a DM.
 */
export function muteOfferedIn(
  canMuteMembers: boolean,
  channel: { type?: string | null } | null | undefined,
): boolean {
  return canMuteMembers && !!channel && chatMuteApplies(channel);
}

/**
 * Whether a message's menu offers Mute on its sender, where
 * {@link muteOfferedIn} says the conversation does: the same messages Time
 * out is offered on (anyone else's confirmed message from a member). The
 * rank rule is the server's: the form reads the member's profile and says
 * when they rank too high, before anything is sent.
 */
export function canMuteSender(
  message: Pick<ChatMessage, "sender_id" | "_status" | "is_deleted"> &
    Partial<Pick<ChatMessage, "kind" | "payload">>,
  viewerId: string | null,
  offeredHere: boolean,
): boolean {
  return canTimeOutSender(message, viewerId, offeredHere);
}

/** A mute with the channel's name, for a profile's lines and menu. */
export interface NamedChatMute {
  channelId: string;
  channelName: string;
  reason: string | null;
}

/**
 * A member's mutes (the profile's `chat_mutes`) named from the viewer's own
 * channel list, in the profile's order. A mute in a channel the viewer
 * doesn't list (one they can't read) is left out, so the profile never
 * names a channel the viewer can't see.
 */
export function namedMutes(mutes: unknown, channels: unknown): NamedChatMute[] {
  if (!Array.isArray(mutes) || !Array.isArray(channels)) return [];
  const names = new Map<string, string>();
  for (const channel of channels as { id?: unknown; name?: unknown }[]) {
    if (typeof channel?.id === "string" && typeof channel.name === "string") {
      names.set(channel.id, channel.name);
    }
  }
  const named: NamedChatMute[] = [];
  for (const mute of mutes as { channel_id?: unknown; reason?: unknown }[]) {
    const channelId =
      typeof mute?.channel_id === "string" ? mute.channel_id : null;
    const channelName = channelId ? names.get(channelId) : undefined;
    if (!channelId || channelName === undefined) continue;
    named.push({
      channelId,
      channelName,
      reason: typeof mute.reason === "string" ? mute.reason : null,
    });
  }
  return named;
}
