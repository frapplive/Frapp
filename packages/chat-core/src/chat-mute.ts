/**
 * Chat mutes on the clients (#6334, `spec/behavior/chat/README.md` § Mutes):
 * what the composer's banner says, which message menus offer Mute, and the
 * copy of the mute form, for one channel or for all channels. Web and the phone read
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

/** One mute a member has, as the API serves it: a channel, or `null` for every channel. */
export interface ChatMuteEntry {
  channel_id: string | null;
  reason: string | null;
}

/** Where a mute reaches, in words: `#general`, or all channels for `null`. */
function place(channelName: string | null): string {
  return channelName === null ? "all channels" : `#${channelName}`;
}

/**
 * The menu entries, the form's title and its commit, on both apps. A
 * `channelName` of `null` is the mute on every channel.
 */
export const CHAT_MUTE_COPY = {
  /** A message's menu entry: the form then picks this channel or all. */
  menu: "Mute…",
  action: (channelName: string | null) => `Mute in ${place(channelName)}`,
  unmute: (channelName: string | null) => `Unmute in ${place(channelName)}`,
  title: (name: string, channelName: string | null) =>
    `Mute ${name} in ${place(channelName)}`,
  /** The form's pick of where, when it opens from a message. */
  where: "Where",
  everywhere: "All channels",
  reason: "Reason",
  reasonPlaceholder: "Optional. They'll see it.",
  commit: "Mute",
  // What the form says about what a mute does, once, under its title.
  effect: (channelName: string | null) =>
    channelName === null
      ? "They can still read and send DMs, but can't post, reply or react in any channel until you unmute them."
      : "They can still read this channel and send DMs, but can't post, reply or react here until you unmute them.",
  unmuteConfirmTitle: (name: string, channelName: string | null) =>
    `Unmute ${name} in ${place(channelName)}?`,
  unmuteConfirmBody: "They can post and react there again right away.",
  // The profile read says the viewer can't (`viewer_can_mute`).
  outOfReach: "You can only mute members ranked below you.",
  /** The same, as the greyed button's hover word. */
  outOfReachWord: "Your rank or higher",
  failed: "Couldn't mute them. Try again.",
  unmuteFailed: "Couldn't unmute them. Try again.",
  /** What a toast says once a mute or an unmute has gone through. */
  done: (name: string, channelName: string | null) =>
    `${name} is muted in ${place(channelName)}`,
  undone: (name: string, channelName: string | null) =>
    `${name} is unmuted in ${place(channelName)}`,
  /**
   * A line on a muted member's profile, per mute, and in the form:
   * `"Muted in #general · Spamming"`, `"Muted in all channels"`.
   */
  mutedIn: (channelName: string | null, reason?: string | null) =>
    `Muted in ${place(channelName)}${reason?.trim() ? ` · ${reason.trim()}` : ""}`,
} as const;

/** The member's mute in `channelId` exactly (`null`: the every-channel mute), or `null`. */
export function muteIn(
  mutes: readonly ChatMuteEntry[] | null | undefined,
  channelId: string | null | undefined,
): ChatMuteEntry | null {
  if (!mutes || channelId === undefined) return null;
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
  // A mute on every channel first: it says the most.
  const everywhere = muteIn(mutes, null);
  const mute = everywhere ?? (channel.id ? muteIn(mutes, channel.id) : null);
  if (!mute) return null;
  const reason = mute.reason?.trim();
  return {
    title: everywhere
      ? "You're muted in all channels"
      : channel.name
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

/** A mute with the channel's name (both `null` for every channel), for a profile's lines and menu. */
export interface NamedChatMute {
  channelId: string | null;
  channelName: string | null;
  reason: string | null;
}

/**
 * A member's mutes (the profile's `chat_mutes`) named from the viewer's own
 * channel list, the every-channel mute first. A mute in a channel the viewer
 * doesn't list (one they can't read, or a list not loaded yet) is left out,
 * so the profile never names a channel the viewer can't see.
 */
export function namedMutes(mutes: unknown, channels: unknown): NamedChatMute[] {
  if (!Array.isArray(mutes)) return [];
  const names = new Map<string, string>();
  for (const channel of (Array.isArray(channels) ? channels : []) as {
    id?: unknown;
    name?: unknown;
  }[]) {
    if (typeof channel?.id === "string" && typeof channel.name === "string") {
      names.set(channel.id, channel.name);
    }
  }
  const everywhere: NamedChatMute[] = [];
  const named: NamedChatMute[] = [];
  for (const mute of mutes as { channel_id?: unknown; reason?: unknown }[]) {
    const reason = typeof mute?.reason === "string" ? mute.reason : null;
    if (mute?.channel_id === null) {
      everywhere.push({ channelId: null, channelName: null, reason });
      continue;
    }
    const channelId =
      typeof mute?.channel_id === "string" ? mute.channel_id : null;
    const channelName = channelId ? names.get(channelId) : undefined;
    if (!channelId || channelName === undefined) continue;
    named.push({ channelId, channelName, reason });
  }
  return [...everywhere, ...named];
}
