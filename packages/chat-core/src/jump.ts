/**
 * A jump to one message (a link, a search hit, a pin, a reply's quote) on
 * web. The new Frapp's chat runs `nextJumpMove`; today's chat keeps its own
 * effect in `chat-shell.tsx` until the cutover's sweep deletes it, and reads
 * only the bound and the words from here, so the two say the same things. The rules are
 * `spec/behavior/chat/README.md` § Messages, Search ("A jump pages back for
 * an old hit, within a bound"): a target that isn't loaded is first looked
 * for after the newest loaded message, since it may be newer than the cache,
 * then paged back for, and the member is told while that runs and when it
 * can't be reached.
 */

/**
 * Older pages a jump loads while looking for its target before it says the
 * message is further back (#1571). Paging is contiguous, so reaching a message
 * costs every page between it and the newest one: at `OLDER_PAGE_LIMIT` rows
 * a page this is two thousand messages, a few seconds of reads, which covers
 * any search hit or bookmark from ordinary use. Past it the target stays
 * pending, so scrolling up still opens it once it loads.
 */
export const JUMP_MAX_OLDER_PAGES = 20;

/** Why a jump couldn't land. */
export type UnreachableReason =
  /** Further back than the bound; scrolling up still opens it. */
  | "far"
  /** The conversation's history ran out without it. */
  | "missing"
  /** A read the jump needed failed. */
  | "error"
  /** The conversation's own messages failed to load. */
  | "unloaded"
  | "deleted";

/** `spec/ui/design-system/writing.md` § Chat (dashboard). */
export const UNREACHABLE_COPY: Record<UnreachableReason, string> = {
  far: "That message is further back than the history loaded here. Scrolling up loads more, and it opens once it loads.",
  missing: "That message isn't in this channel anymore.",
  error: "Couldn't load the messages needed to reach that message.",
  unloaded: "Couldn't load this channel's messages to reach that message.",
  deleted: "That message was deleted.",
};

/** Said while a jump reads history for its target. */
export const JUMP_SEEKING_COPY = "Finding that message...";

/** Said while the target is loaded but the block list can't vouch for it yet. */
export const JUMP_HELD_COPY =
  "That message is waiting on your block list. It opens once the list loads.";

/** What one jump has read so far. A new jump starts from `newJumpSeek()`. */
export interface JumpSeek {
  /** Older pages this jump asked for. */
  pages: number;
  /** The one forward read was asked for. */
  caughtUp: boolean;
  /** That forward read failed, so "newer than the cache" is unchecked. */
  forwardFailed: boolean;
}

export function newJumpSeek(): JumpSeek {
  return { pages: 0, caughtUp: false, forwardFailed: false };
}

/** What a jump does next. */
export type JumpMove =
  /** Nothing yet: the conversation is loading, or the block list is. */
  | { kind: "wait"; held: boolean }
  /** The row is drawn: scroll to it. */
  | { kind: "scroll" }
  /** Read what arrived after the newest loaded message, once. */
  | { kind: "forward" }
  /** Read one older page, unless one is already being read. */
  | { kind: "older" }
  | { kind: "stop"; reason: UnreachableReason };

/**
 * The next move of a jump, from what the conversation holds. Pure: the
 * caller scrolls, reads and counts (`seek`), and asks again when anything
 * here changes.
 *
 * The first read is forward, not back. A target can be newer than the cache
 * as easily as older (a notification for a message posted during a realtime
 * gap), and paging back for it would spend the budget in the wrong
 * direction and then call it gone. A failed forward read leaves that
 * unchecked, so no verdict after it may say the message is gone or further
 * back. A failed older page from before this jump (a scroll up that failed)
 * doesn't stop it trying; only a page it asked for does.
 */
export function nextJumpMove(input: {
  /** The conversation's first page is still loading. */
  loading: boolean;
  /**
   * The timeline draws the target's row. A deleted message that started a
   * thread with replies left is still drawn, for its thread, and is gone to
   * like any other row.
   */
  drawn: boolean;
  /** Loaded, but held back by a block list that hasn't answered. */
  held: boolean;
  /** Loaded and deleted. It only stops a jump whose row isn't drawn. */
  deleted: boolean;
  /** The conversation's messages failed to load. */
  loadError: boolean;
  hasOlder: boolean;
  olderError: boolean;
  seek: JumpSeek;
}): JumpMove {
  if (input.loading) return { kind: "wait", held: false };
  if (input.drawn) return { kind: "scroll" };
  if (input.held) return { kind: "wait", held: true };
  if (input.deleted) return { kind: "stop", reason: "deleted" };
  if (input.loadError) return { kind: "stop", reason: "unloaded" };
  if (!input.seek.caughtUp) return { kind: "forward" };
  const failed = input.olderError && input.seek.pages > 0;
  if (input.hasOlder && input.seek.pages < JUMP_MAX_OLDER_PAGES && !failed) {
    return { kind: "older" };
  }
  return {
    kind: "stop",
    reason:
      failed || input.seek.forwardFailed
        ? "error"
        : input.hasOlder
          ? "far"
          : "missing",
  };
}
