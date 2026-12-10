/**
 * What waits above a composer's field in the new chat, on web and on the
 * phone alike (#6990), so the two can't drift: a message being replied to,
 * one of the member's own being edited, one waiting to be forwarded
 * here (#6524, #7028), or posted minutes waiting to be sent here as a card
 * (#7285). Only one waits at a time.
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
  | { kind: "minutes"; meetingId: string; name: string; text: string };

/**
 * Whether an edit would change nothing: the words as shown when it opened,
 * trimmed, against the words now. Saving one just closes the edit, as
 * today's phone and web do, rather than writing an unchanged row.
 */
export function editUnchanged(opened: string, now: string): boolean {
  return opened.trim() === now.trim();
}
