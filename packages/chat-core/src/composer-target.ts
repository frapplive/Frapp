import { composerCardKey, type ComposerCard } from "./composer-card";

/**
 * What waits above a composer's field in the new chat, on web and on the
 * phone alike (#6990), so the two can't drift: a message being replied to,
 * one of the member's own being edited, one waiting to be forwarded
 * here (#6524, #7028), or posted minutes waiting to be sent here as a card
 * (#7285), or a Frapp Intelligence answer waiting to be posted for everyone
 * here (#7370). Only one waits at a time.
 */
export type ComposerTarget =
  /**
   * A reply: who wrote the message, and its one line (`replyPreviewText`).
   * `messageId` is the message itself; the send normalizes it to its
   * thread's root (`replyTargetId`) where that matters.
   */
  | { kind: "reply"; messageId: string; name: string; text: string }
  /** An edit: the message's words as they stand, tokens and all. */
  | { kind: "edit"; messageId: string; text: string }
  /**
   * A message waiting to be forwarded here: who wrote it, where they can be
   * named, and its one line (`forwardTargetLine`).
   */
  | { kind: "forward"; messageId: string; name: string | null; text: string }
  /**
   * Posted minutes waiting to be sent here as a card (#7285): the meeting's
   * name, and the card's line ("Sunday, November 29 · Chapter meeting").
   */
  | { kind: "minutes"; meetingId: string; name: string; text: string }
  /**
   * A Frapp Intelligence answer drawn here for its asker alone, waiting to
   * be posted for everyone here (#7370): its turn in the Ask conversation,
   * the question, and the answer's one line. What not everyone here can
   * open is the post's to say (`useAskPostStage`), not the strip's.
   */
  | { kind: "ask"; turnId: string; question: string; text: string }
  /**
   * A card waiting inside the box until Send (#8187): a poll, task, event
   * or GIF the plus made, or a task, event or document sent here from its
   * own menu. Drawn inside the box, over the words, never as a strip above.
   */
  | { kind: "card"; card: ComposerCard };

/**
 * What waits, as one key: a strip opening, or one waiting changing, is a new
 * key, so a shell can tell a send's answer is still about what waits.
 * Empty with nothing waiting.
 */
export function composerTargetKey(target: ComposerTarget | null): string {
  if (!target) return "";
  switch (target.kind) {
    case "minutes":
      return `minutes:${target.meetingId}`;
    case "ask":
      return `ask:${target.turnId}`;
    case "card":
      return `card:${composerCardKey(target.card)}`;
    default:
      return `${target.kind}:${target.messageId}`;
  }
}

/**
 * Whether an edit would change nothing: the words as shown when it opened,
 * trimmed, against the words now. Saving one just closes the edit, as
 * today's phone and web do, rather than writing an unchanged row.
 */
export function editUnchanged(opened: string, now: string): boolean {
  return opened.trim() === now.trim();
}
