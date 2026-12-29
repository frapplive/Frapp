/**
 * The box in the composer's place while a member can't post where they are
 * (#8299; `spec/behavior/chat/README.md` § Timeouts and § Mutes): timed out
 * of the chapter's channels, with how long is left, or muted in this channel
 * or all of them. Web and the phone draw it from this, so the two say the
 * same. A DM, which neither reaches, holds nothing.
 */

import { chatMuteApplies, chatTimeoutApplies } from "@repo/validation";
import { CHAT_MUTE_COPY, muteIn, type ChatMuteEntry } from "./chat-mute";
import {
  CHAT_TIMEOUT_COPY,
  runningTimeoutLine,
  timeLeftWords,
  type ChatTimeoutState,
} from "./chat-timeout";

export type ComposerHold = {
  /** `stop`: Frapp stopped them from writing to other chapters. */
  kind: "timeout" | "mute" | "stop";
  /** `"Timed out"`, `"Muted in #general"`, `"Muted in all channels"`. */
  title: string;
  /** How long is left, for a timeout: `"42 minutes left"`. A mute has no end. */
  detail: string | null;
  /** The two read as one, for a screen reader: `"Timed out, 42 minutes left"`. */
  label: string;
  /** When a timeout ends (ms), so a screen can bring the composer back on time. */
  endsAt: number | null;
};

/**
 * What holds the composer in `channel`, or `null` when nothing does. A
 * timeout comes first: it says when it ends, and a mute under it still holds
 * after.
 */
export function composerHold({
  timeout,
  mutes,
  channel,
  now,
}: {
  timeout: ChatTimeoutState | null | undefined;
  mutes: readonly ChatMuteEntry[] | null | undefined;
  channel:
    | { id?: string | null; name?: string | null; type?: string | null }
    | null
    | undefined;
  now: Date;
}): ComposerHold | null {
  if (!channel) return null;
  const rest =
    timeout?.until && chatTimeoutApplies(channel)
      ? timeLeftWords(timeout.until, now)
      : null;
  if (timeout?.until && rest) {
    const title = CHAT_TIMEOUT_COPY.word;
    return {
      kind: "timeout",
      title,
      detail: rest,
      label: runningTimeoutLine(timeout.until, now) ?? title,
      endsAt: Date.parse(timeout.until),
    };
  }
  if (!chatMuteApplies(channel)) return null;
  // A mute on every channel first: it says the most.
  const everywhere = muteIn(mutes, null);
  const here = everywhere ?? (channel.id ? muteIn(mutes, channel.id) : null);
  if (!here) return null;
  const title = everywhere
    ? CHAT_MUTE_COPY.mutedIn(null)
    : channel.name
      ? CHAT_MUTE_COPY.mutedIn(channel.name)
      : "Muted in this channel";
  return { kind: "mute", title, detail: null, label: title, endsAt: null };
}
