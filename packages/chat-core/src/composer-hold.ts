/**
 * The box in the composer's place while a member can't post where they are
 * (#8299; `spec/behavior/chat/README.md` § Timeouts and § Mutes): timed out
 * of the chapter's channels, with how long is left, muted in this channel or
 * all of them, stopped by Frapp from writing to other chapters, or waiting for
 * someone at one to write back. Web and the phone draw it from this, so the two
 * say the same. A DM, which none of them reaches, holds nothing.
 */

import {
  BETWEEN_WORDS,
  chatMuteApplies,
  chatTimeoutApplies,
  isBetweenChapters,
} from "@repo/validation";
import { CHAT_MUTE_COPY, muteIn, type ChatMuteEntry } from "./chat-mute";
import {
  CHAT_TIMEOUT_COPY,
  runningTimeoutLine,
  timeLeftWords,
  type ChatTimeoutState,
} from "./chat-timeout";

/** Frapp's stop on writing to other chapters; a null `until` has no end. */
export type SharedStop = { until: string | null };

export type ComposerHold = {
  /**
   * `stop`: Frapp stopped them from writing to other chapters. `texts`: they
   * sent all that goes before a reply.
   */
  kind: "timeout" | "mute" | "stop" | "texts";
  /** `"Timed out"`, `"Muted in #general"`, `"Muted in all channels"`. */
  title: string;
  /**
   * How long is left: `"42 minutes left"`. A mute has no end, nor has a stop
   * that lasts until Frapp lifts it.
   */
  detail: string | null;
  /** The two read as one, for a screen reader: `"Timed out, 42 minutes left"`. */
  label: string;
  /** When it ends (ms), so a screen can bring the composer back on time. */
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
  stopped,
  channel,
  now,
}: {
  timeout: ChatTimeoutState | null | undefined;
  mutes: readonly ChatMuteEntry[] | null | undefined;
  stopped?: SharedStop | null;
  channel:
    | {
        id?: string | null;
        name?: string | null;
        type?: string | null;
        closed?: "gone" | null;
        texts_left?: number | null;
      }
    | null
    | undefined;
  now: Date;
}): ComposerHold | null {
  if (!channel) return null;
  // A chapter's own timeouts and mutes never reach a conversation between
  // chapters, nor a stop anywhere else.
  if (isBetweenChapters(channel)) {
    return stopHold(stopped, now) ?? textsHold(channel);
  }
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

function stopHold(
  stopped: SharedStop | null | undefined,
  now: Date,
): ComposerHold | null {
  if (!stopped) return null;
  const title = BETWEEN_WORDS.stopped;
  const { until } = stopped;
  if (until === null) {
    return { kind: "stop", title, detail: null, label: title, endsAt: null };
  }
  const detail = timeLeftWords(until, now);
  if (!detail) return null;
  return {
    kind: "stop",
    title,
    detail,
    label: `${title}, ${detail.toLowerCase()}`,
    endsAt: Date.parse(until),
  };
}

/** A closed one says so instead: no reply is coming. */
function textsHold({
  closed,
  texts_left,
}: {
  closed?: "gone" | null;
  texts_left?: number | null;
}): ComposerHold | null {
  if (closed || texts_left !== 0) return null;
  const title = BETWEEN_WORDS.textsUsed;
  return { kind: "texts", title, detail: null, label: title, endsAt: null };
}
