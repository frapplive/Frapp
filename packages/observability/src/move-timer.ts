/**
 * Click to content (#7604): how long a member waits between pressing
 * something and seeing what they pressed for, on web and the phone, and what
 * the move asked of the network on the way.
 *
 * One move is a press (or a key that moves), then the first frame that
 * answers it (`responded`: the address changed or a skeleton drew), then the
 * screen saying its content is there (`content`, the marker each new-look
 * screen carries). Page requests (a document or an RSC payload on web) and
 * API reads are counted while the move is open. A move nobody reports within
 * {@link MOVE_ABANDON_MS} is dropped as abandoned, never sent as slow: a press
 * that opened nothing (a button that only toggles) must not read as a slow
 * screen.
 *
 * Pure: the clock, the timer and what happens to a finished move are given.
 * Each app wires it to its own touches, its own network counts and Sentry
 * (`apps/web/frapp/shell/move-timer.tsx`, `apps/mobile/frapp/shell/
 * move-timer.tsx`). It records route templates and screen names only
 * (`settings/[page]`), never an id or a name, so a finished move carries
 * nothing about a member.
 */

/** A move nobody reports within this long is dropped as abandoned. */
export const MOVE_ABANDON_MS = 10_000;

/** One finished move, as it is sent. */
export interface MoveRecord {
  /** The screen the member was on (its marker's name), or `null` at launch. */
  from: string | null;
  /** The screen that reported its content. */
  to: string;
  /**
   * Press to the first frame that answered it. When the content itself was
   * that frame (a screen drawn from what the app had), the two are equal.
   */
  responseMs: number;
  /** Press to the content. */
  contentMs: number;
  /** The content was already there when the screen first drew (a cache hit). */
  seenBefore: boolean;
  /** Documents and RSC payloads fetched during the move (web; 0 on the phone). */
  pageRequests: number;
  /** API requests sent during the move (a batched trip counts once). */
  apiReads: number;
}

/** What the timer needs from its app. */
export interface MoveTimerOptions {
  now: () => number;
  /** A finished move. */
  onMove: (move: MoveRecord) => void;
  /** Defaults to {@link MOVE_ABANDON_MS}. */
  abandonAfterMs?: number;
  /**
   * The page fetches the move waited on, read from the app's own record
   * when the move ends: those that started between the press and the frame
   * that answered it (or the content, when none was seen). A fetch that
   * starts after the page answered is the new page reading ahead, which no
   * one waited on. Without it, `pageRequest()` calls are counted.
   */
  pageRequestsDuring?: (start: number, end: number) => number;
}

/** The timer an app drives. */
export interface MoveTimer {
  /**
   * A press or a key that may move. A second press restarts the clock only
   * while nothing has answered the first.
   */
  press: () => void;
  /** The first frame that answered the press (only the first counts). */
  responded: () => void;
  /** A document or RSC payload was fetched. */
  pageRequest: () => void;
  /** An API request went out. */
  apiRead: () => void;
  /**
   * A screen's content is there, at `address` (what armed its marker: the
   * page with its parameters, never sent). Ends the open move with it as
   * `to`; with no move open it only becomes the `from` of the next one. The
   * address already current reporting again (its marker remounted) ends
   * nothing, but the same screen at a new address (another channel) does.
   */
  content: (
    screen: string,
    options: { seenBefore: boolean; address: string },
  ) => void;
  /** The move in progress, for a walk that reads its counts. */
  open: () => Readonly<OpenMove> | null;
  /** The screen that last reported its content. */
  current: () => string | null;
}

/** A move in progress. */
export interface OpenMove {
  pressedAt: number;
  respondedAt: number | null;
  from: string | null;
  pageRequests: number;
  apiReads: number;
}

export function createMoveTimer(options: MoveTimerOptions): MoveTimer {
  const abandonAfter = options.abandonAfterMs ?? MOVE_ABANDON_MS;
  let move: OpenMove | null = null;
  let current: string | null = null;
  let currentAddress: string | null = null;

  // Lazy: an open move past its limit is dropped by the next event that
  // reads it, so the timer needs no timer of its own.
  const live = (): OpenMove | null => {
    if (move && options.now() - move.pressedAt > abandonAfter) move = null;
    return move;
  };

  return {
    press() {
      // A touch after the page has answered (a scroll, an impatient second
      // tap) is part of the move under way, not a new one, so the clock and
      // the counts run from the first press: a slow move is never reported
      // fast. A press nothing answered yet (a tap that moved nothing) is
      // replaced.
      if (live()?.respondedAt != null) return;
      move = {
        pressedAt: options.now(),
        respondedAt: null,
        from: current,
        pageRequests: 0,
        apiReads: 0,
      };
    },
    responded() {
      const open = live();
      if (open && open.respondedAt === null) open.respondedAt = options.now();
    },
    pageRequest() {
      const open = live();
      if (open) open.pageRequests += 1;
    },
    apiRead() {
      const open = live();
      if (open) open.apiReads += 1;
    },
    content(screen, { seenBefore, address }) {
      const open = live();
      if (!open) {
        current = screen;
        currentAddress = address;
        return;
      }
      // The address already showing reported again (its marker remounted):
      // the press hasn't opened anything yet.
      if (address === currentAddress) return;
      const at = options.now();
      const pageRequests = options.pageRequestsDuring
        ? options.pageRequestsDuring(open.pressedAt, open.respondedAt ?? at)
        : open.pageRequests;
      move = null;
      current = screen;
      currentAddress = address;
      options.onMove({
        from: open.from,
        to: screen,
        responseMs: (open.respondedAt ?? at) - open.pressedAt,
        contentMs: at - open.pressedAt,
        seenBefore,
        pageRequests,
        apiReads: open.apiReads,
      });
    },
    open: () => live(),
    current: () => current,
  };
}

/** The span's name and op, one per move (`spec/behavior/observability.md`). */
export const MOVE_SPAN_OP = "ui.move";

/** A move's span attributes: no member, chapter or channel id. */
export function moveSpanAttributes(
  move: MoveRecord,
): Record<string, string | number | boolean> {
  return {
    "move.from": move.from ?? "launch",
    "move.to": move.to,
    "move.response_ms": move.responseMs,
    "move.content_ms": move.contentMs,
    "move.seen_before": move.seenBefore,
    "move.page_requests": move.pageRequests,
    "move.api_reads": move.apiReads,
  };
}

/**
 * A screen name as the marker gives it, checked: lower-case words of letters
 * and `-`, joined by `/`, and `[param]` templates; no digits, so an id or a
 * name can't ride along in one by mistake.
 */
export function isMoveScreenName(name: string): boolean {
  return /^([a-z][a-z-]*|\[[a-z]+\])(\/([a-z][a-z-]*|\[[a-z]+\]))*$/.test(
    name,
  );
}

/**
 * When a screen's content is there (#7604): the screen's marker arms it with
 * its name, and each skeleton on show holds it open, so the content is there
 * at the first frame after the marker is armed with no skeleton left. One
 * rule for every screen, kept by the shared skeleton (`frapp/ui/states.tsx`
 * on both apps), instead of a ready flag per screen. `seenBefore` is whether
 * no skeleton was showing when the marker armed: the screen drew from what
 * the app already had.
 */
export interface ContentGate {
  /** A skeleton is showing; call what it returns when it goes. */
  hold: () => () => void;
  /** A screen's marker: it is now the screen being opened. */
  arm: (screen: string, address: string) => void;
}

export function createContentGate(
  timer: Pick<MoveTimer, "content" | "responded">,
  nextFrame: (run: () => void) => void,
): ContentGate {
  let holds = 0;
  let pending: {
    screen: string;
    address: string;
    seenBefore: boolean;
  } | null = null;
  let waiting = false;
  let armedAddress: string | null = null;
  const settle = () => {
    if (!pending || holds > 0 || waiting) return;
    waiting = true;
    nextFrame(() => {
      waiting = false;
      if (!pending || holds > 0) return;
      const { screen, address, seenBefore } = pending;
      pending = null;
      timer.content(screen, { seenBefore, address });
    });
  };
  return {
    hold() {
      // A skeleton showing is the page answering a press.
      timer.responded();
      holds += 1;
      let released = false;
      return () => {
        if (released) return;
        released = true;
        holds -= 1;
        settle();
      };
    },
    arm(screen, address) {
      // A new address is the page answering a press; a marker remounting on
      // the same one isn't.
      if (address !== armedAddress) timer.responded();
      armedAddress = address;
      pending = { screen, address, seenBefore: holds === 0 };
      settle();
    },
  };
}
