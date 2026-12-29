import {
  ARCHIVED_CHANNEL_LINE,
  BETWEEN_WORDS,
  COMPOSER_WORDS,
  isBetweenChapters,
} from "@repo/validation";
import type { ComposerHold } from "./composer-hold";
import { channelAllowsThreadReplies } from "./message-actions";

type WritableChannel = {
  type?: string | null;
  can_post?: boolean | null;
  is_read_only?: boolean | null;
  is_audit_log?: boolean | null;
  archived_at?: string | null;
};

/**
 * What the member may write in one place, and what stands where its composer
 * would: `closedLine` where it is closed to them, else the box of `held`, else
 * the composer.
 */
export type WritingHere = {
  /** Words, a quote reply and an edit alike: each authorizes as a post. */
  canPost: boolean;
  canReact: boolean;
  held: ComposerHold | null;
  closedLine: string | null;
};

/**
 * Who may post and react in a conversation and in its threads, on web and on
 * the phone. The server decides; this offers what it would take.
 *
 * - A channel closed to the member (a who-can-post list, the audit log, an
 *   archived conversation) says so rather than how long a timeout has left:
 *   the box would promise a composer when the time is up.
 * - Between chapters only a council's announcements are closed, and only to
 *   its chapters, who may still react. `can_post` is also false there while
 *   Frapp has someone stopped, which `hold` says, so it never closes a job's
 *   channel: a stop that just ended would leave a line that isn't true until
 *   the list is read again.
 */
export function channelWriting({
  channel,
  hold,
  isCouncil,
}: {
  channel: WritableChannel;
  /** What holds the composer here (`composerHold`). */
  hold: ComposerHold | null;
  /** The member is using a council, not a chapter. */
  isCouncil: boolean;
}): WritingHere & { thread: WritingHere } {
  const between = isBetweenChapters(channel);
  const isAuditLog = channel.is_audit_log === true;
  const at = (open: boolean): WritingHere => {
    const canPost = open && !hold;
    return {
      canPost,
      canReact: between ? !hold : canPost,
      held: open ? hold : null,
      closedLine: open ? null : closedLine(channel),
    };
  };
  if (between) {
    const here = at(
      channel.type !== "COUNCIL_ANNOUNCEMENTS" ||
        isCouncil ||
        channel.can_post === true,
    );
    return { ...here, thread: here };
  }
  return {
    ...at(!isAuditLog && (channel.can_post ?? !channel.is_read_only)),
    thread: at(channelAllowsThreadReplies(channel)),
  };
}

/** Archived comes first: nobody can post there, whatever their roles (#2199). */
function closedLine(channel: WritableChannel): string {
  if (channel.archived_at) return ARCHIVED_CHANNEL_LINE;
  // `#chapter-audit` (#3909).
  if (channel.is_audit_log) return "Only Frapp posts here.";
  return isBetweenChapters(channel)
    ? BETWEEN_WORDS.onlyCouncil
    : COMPOSER_WORDS.readOnly;
}
