import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  JUMP_HELD_COPY,
  JUMP_SEEKING_COPY,
  newJumpSeek,
  nextJumpMove,
  UNREACHABLE_COPY,
  type JumpMove,
  type JumpSeek,
} from "@repo/chat-core/jump";
import type { ChatMessage } from "@repo/chat-core/types";

/** How long the message a jump landed on stays lit, in milliseconds. */
export const JUMP_LIT_FOR = 2400;

/** One jump: its message, which request it is, and what it has read so far. */
type Jump = { id: string; key: number; seek: JumpSeek };

/** A message a jump reached, and which jump it was (one scroll each). */
export type JumpLanding = { id: string; key: number };

/** What the conversation says about a jump that hasn't landed. */
export type JumpNotice = {
  line: string;
  /** Reading for it now: said, with nothing to press but a way to stop. */
  seeking: boolean;
};

/** The words for a jump's move, or `null` where there is nothing to say. */
function jumpNotice(move: JumpMove | null): JumpNotice | null {
  if (!move) return null;
  switch (move.kind) {
    case "wait":
      return move.held ? { line: JUMP_HELD_COPY, seeking: false } : null;
    case "forward":
    case "older":
      return { line: JUMP_SEEKING_COPY, seeking: true };
    case "stop":
      return { line: UNREACHABLE_COPY[move.reason], seeking: false };
    case "scroll":
      return null;
  }
}

/**
 * A jump to one message in the open conversation, on web (#6450) and the
 * phone (#6993): the message the address or route names (`&message=`, a
 * link, a notification, a search hit in another conversation), or one asked
 * for from here (a pin, a search hit, a reply's quote). The rules are
 * `@repo/chat-core/jump`'s: a target that isn't loaded is looked for after
 * the newest loaded message, then paged back for within a bound, and the
 * conversation says so meanwhile and says why when it can't be reached. A
 * target that didn't land stays wanted, so scrolling up still opens it once
 * it loads; Dismiss gives it up.
 *
 * `message=` is a one-shot: `consumeNamed` takes it off the address once the
 * jump has landed or been found out of reach, so a reload, or coming back to
 * the screen, doesn't jump again. That read and clear is the only part the
 * two platforms do differently (web: `consumeAddressParam`; the phone: the
 * route's own), so each passes its own in (#7585).
 *
 * Nothing here is set from an effect. What the jump does next is worked out
 * as the conversation draws (`nextJumpMove`); the effect only reads, and
 * what it has read comes back from its reads. The scroll is the timeline's
 * own, so a timeline drawn afresh still ends up on the message.
 */
export function useMessageJump(input: {
  /** The message the address or route names, if any. */
  named: string | null;
  /**
   * The member's own read has answered, so the rows are the live window and
   * not the screenful kept from the last visit: a jump that read history
   * against those would call a message out of reach seconds before the live
   * rows bring it (today's rule, #2249).
   */
  ready: boolean;
  messages: readonly ChatMessage[];
  /** The messages the timeline draws a row for. */
  drawnIds: ReadonlySet<string>;
  isLoading: boolean;
  /**
   * The newest page is being read, on its first try. A target that isn't
   * loaded may be on it, so the read for what is newer waits for it rather
   * than go out beside it, though not through that read's retries.
   */
  isReadingNewest: boolean;
  loadError: boolean;
  hasOlder: boolean;
  isLoadingOlder: boolean;
  olderError: boolean;
  loadOlder: () => Promise<unknown>;
  loadNewer: () => Promise<number | null>;
  /** Takes `message=` off the address or route, once its jump is over. */
  consumeNamed: (messageId: string) => void;
}): {
  jumpTo: (messageId: string) => void;
  notice: JumpNotice | null;
  dismiss: () => void;
  /**
   * A jump is under way or has just landed: it owns where the timeline
   * opens, so the "New" line isn't scrolled to over it.
   */
  active: boolean;
  /** The message that jump is for: null once it is given up, or over. */
  sought: string | null;
  /**
   * The message a jump has reached, for as long as it stays lit: the
   * timeline scrolls to it once per `key`, and lights its row.
   */
  landing: JumpLanding | null;
  /**
   * The timeline is still on its way to the message, or just got there: the
   * landing lasts its full time from here. The phone's list draws its way
   * back to a message far up (`useJumpToMessage`), which can take as long as
   * the row stays lit (#9330). Nothing to do for one that scrolls at once.
   */
  keepLanding: () => void;
} {
  const { named, loadOlder, loadNewer, consumeNamed } = input;
  const [jump, setJump] = useState<Jump | null>(null);
  // The address's message becomes a jump as it is first seen, here and not
  // in an effect, so the first draw already knows it.
  const [seen, setSeen] = useState<string | null>(null);
  if (named !== seen) {
    setSeen(named);
    if (named) {
      setJump((current) => ({
        id: named,
        key: (current?.key ?? 0) + 1,
        seek: newJumpSeek(),
      }));
    }
  }

  const found = jump
    ? input.messages.find((message) => message.id === jump.id)
    : undefined;
  const drawn = jump ? input.drawnIds.has(jump.id) : false;
  const move =
    jump && input.ready
      ? nextJumpMove({
          loading: input.isLoading,
          drawn,
          held: !!found && !found.is_deleted && !drawn,
          deleted: found?.is_deleted === true,
          loadError: input.loadError,
          hasOlder: input.hasOlder,
          olderError: input.olderError,
          seek: jump.seek,
        })
      : null;
  const kind = move?.kind ?? null;
  const key = jump?.key ?? null;
  const id = jump?.id ?? null;
  const pages = jump?.seek.pages ?? 0;
  const caughtUp = jump?.seek.caughtUp ?? false;
  const { isLoadingOlder, isReadingNewest } = input;

  // One read at a time per jump: the forward read, then one older page
  // after another. `pages` and `caughtUp` are what a read hands back, so
  // the next is asked for once the last has said what it found.
  const reads = useRef<{ key: number | null; reading: boolean }>({
    key: null,
    reading: false,
  });
  useEffect(() => {
    if (key === null || (kind !== "forward" && kind !== "older")) return;
    if (reads.current.key !== key) reads.current = { key, reading: false };
    const mine = reads.current;
    if (mine.reading || (kind === "older" ? isLoadingOlder : isReadingNewest))
      return;
    mine.reading = true;
    const settle = (result: unknown) => {
      mine.reading = false;
      setJump((current) =>
        current?.key !== key
          ? current
          : {
              ...current,
              seek:
                kind === "forward"
                  ? {
                      ...current.seek,
                      caughtUp: true,
                      forwardFailed: result === null,
                    }
                  : { ...current.seek, pages: current.seek.pages + 1 },
            },
      );
    };
    void (kind === "forward" ? loadNewer() : loadOlder()).then(settle, () =>
      settle(null),
    );
  }, [
    key,
    kind,
    pages,
    caughtUp,
    isLoadingOlder,
    isReadingNewest,
    loadNewer,
    loadOlder,
  ]);

  // Reached: the timeline scrolls to the row and lights it
  // (`Timeline`'s `landing`), and after a moment the jump is over.
  const landed = kind === "scroll";
  const lasting = useRef<{ restart: () => void } | null>(null);
  useEffect(() => {
    if (!landed || key === null) return;
    const start = () =>
      setTimeout(
        () => setJump((current) => (current?.key === key ? null : current)),
        JUMP_LIT_FOR,
      );
    let timer = start();
    lasting.current = {
      restart: () => {
        clearTimeout(timer);
        timer = start();
      },
    };
    return () => {
      clearTimeout(timer);
      lasting.current = null;
    };
  }, [landed, key]);
  const keepLanding = useCallback(() => lasting.current?.restart(), []);

  // The address's mark comes off once its jump has an outcome, and also
  // once the jump is no longer the address's own: another one asked for
  // from here took its place, or it was given up. Left on, a reload or a
  // copied address would start it again.
  const settled =
    move !== null &&
    (move.kind === "scroll" ||
      move.kind === "stop" ||
      (move.kind === "wait" && move.held));
  const over = named !== null && named === seen && (id !== named || settled);
  useEffect(() => {
    if (named && over) consumeNamed(named);
  }, [named, over, consumeNamed]);

  const landing = useMemo<JumpLanding | null>(
    () => (landed && id !== null && key !== null ? { id, key } : null),
    [landed, id, key],
  );

  const jumpTo = useCallback(
    (messageId: string) =>
      setJump((current) => ({
        id: messageId,
        key: (current?.key ?? 0) + 1,
        seek: newJumpSeek(),
      })),
    [],
  );
  const dismiss = useCallback(() => setJump(null), []);

  return {
    jumpTo,
    notice: jumpNotice(move),
    dismiss,
    active: jump !== null,
    sought: id,
    landing,
    keepLanding,
  };
}
