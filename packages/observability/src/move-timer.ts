/**
 * Click to content (#7604): how long a member waits between pressing
 * something and seeing what they pressed for, on web and the phone, and what
 * the move asked of the network on the way.
 *
 * One move is a press (or a key that moves), then the first frame that
 * answers it (`responded`: the address changed or a skeleton drew), then the
 * screen saying its content is there (`content`, the marker each new-look
 * screen carries). Page requests (a document or an RSC payload on web) and
 * API reads are counted while the move is open. A press nothing answers
 * within {@link MOVE_ABANDON_MS} is dropped as abandoned, never sent as slow: a
 * press that opened nothing (a button that only toggles) must not read as a
 * slow screen. A move whose screen is up and loading is kept for its content
 * up to {@link MOVE_SLOW_LIMIT_MS}, and a screen still loading
 * {@link MOVE_STALL_MS} after it came up is reported as stalled (#8053): on
 * 2026-12-15 channels hung for 5 to 45 s on the phone and nothing was sent,
 * because every open slower than the abandon limit was dropped.
 *
 * Pure: the clock, the timer and what happens to a finished move are given.
 * Each app wires it to its own touches, its own network counts and Sentry
 * (`apps/web/frapp/shell/move-timer.tsx`, `apps/mobile/frapp/shell/
 * move-timer.tsx`). It records route templates and screen names only
 * (`settings/[page]`), never an id or a name, so a finished move carries
 * nothing about a member.
 */

import { getRecorder } from "./recorder";

/** A move with no screen loading for it is dropped as abandoned after this. */
export const MOVE_ABANDON_MS = 10_000;

/**
 * A screen a press opened that is still loading this long after it came up
 * is reported as stalled (#8053; Paul picked 5 s on 2026-12-15). In the 28
 * chat and channel opens Sentry held from before that day's hang, none
 * passed 3 s.
 */
export const MOVE_STALL_MS = 5_000;

/**
 * A move whose screen is loading is kept this long for its content, then
 * dropped: past it the wait says nothing more than its stall report did.
 */
export const MOVE_SLOW_LIMIT_MS = 60_000;

/** At most this many stall reports in one run of the app. */
export const MOVE_STALL_REPORTS_PER_RUN = 5;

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
  /**
   * A swipe back brought the screen, so the move is timed from the screen's
   * arrival ({@link MoveTimer.swiping}) and `responseMs` is 0.
   */
  swiped: boolean;
  /** The press loaded the whole app again ({@link MoveTimer.resume}; web). */
  reloaded: boolean;
}

/** What the timer needs from its app. */
export interface MoveTimerOptions {
  now: () => number;
  /** A finished move. */
  onMove: (move: MoveRecord) => void;
  /** Defaults to {@link MOVE_ABANDON_MS}. */
  abandonAfterMs?: number;
  /** Defaults to {@link MOVE_SLOW_LIMIT_MS}. */
  slowLimitMs?: number;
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
  /**
   * A swipe back is taking the open screen away, or (`false`) let go of it.
   * The screen follows the finger, and an iPhone changes the address only once
   * the slide has ended, so the next address is timed from its arrival: the
   * swipe itself is nobody waiting.
   */
  swiping: (away: boolean) => void;
  /**
   * The press was made `waitedMs` ago, on the page before this one: it loaded
   * the whole app again, and is still waiting.
   */
  resume: (waitedMs: number, from: string | null) => void;
  /** The first frame that answered the press (only the first counts). */
  responded: () => void;
  /**
   * The page moved to a new address. When the member pressed again after the
   * page had answered the open move (Back out of a screen still loading, a
   * second row), that later press is the one this address answers, so the
   * move starts over from it: the wait on the screen they left is not
   * counted into the one they went to. Any later press counts, however long
   * before the address changed: on a thread too busy to draw (#8051) a Back
   * press is answered seconds late, and it must still end the wait it backed
   * out of. The price is a loading screen that moves itself on after the
   * member touched it (a redirect once its read lands): that reads as the
   * touch having moved it, so the move is timed from the touch.
   */
  movedOn: () => void;
  /**
   * A screen is up and loading for the open move: it is a wait, not a press
   * that opened nothing, so it is kept past the abandon limit, up to
   * {@link MOVE_SLOW_LIMIT_MS}, and sent as slow when its content shows.
   */
  keep: () => void;
  /** The app left the foreground: nobody is waiting on the open move. */
  cancel: () => void;
  /** A document or RSC payload was fetched. */
  pageRequest: () => void;
  /**
   * An API read went out. Returns what to call when it is answered, with
   * whether it succeeded (#8162): until then it is in flight
   * ({@link MoveTimer.inFlight}), and one that failed (an error, a timeout,
   * a non-2xx status) marks the move it went out in as having met a failed
   * read, which a retry waits out with nothing in flight.
   */
  apiRead: () => (ok: boolean) => void;
  /**
   * API reads in flight now, from any move or none: a screen can wait on a
   * read that went out before its press (a prefetch it joined).
   */
  inFlight: () => number;
  /**
   * The same for a file a screen is waiting on that comes straight from
   * storage, not the API (#9236): a PDF, or one piece of it.
   */
  fileRead: () => (ok: boolean) => void;
  /** File reads in flight now, from any move or none. */
  filesInFlight: () => number;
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
  /** The screen showing took something off its own address, and is still it. */
  readdressed: (from: string, to: string) => void;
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
  /** Of those, the ones that failed (#8162). */
  apiFailed: number;
  /** Files read straight from storage for it (#9236). */
  fileReads: number;
  /** Of those, the ones that failed. */
  fileFailed: number;
  /** A screen is loading for it (`keep`): it outlives the abandon limit. */
  kept: boolean;
  /** A swipe back brought its screen, and `pressedAt` is when that arrived. */
  swiped: boolean;
  /** It was pressed on the page before this one. */
  reloaded: boolean;
}

export function createMoveTimer(options: MoveTimerOptions): MoveTimer {
  const abandonAfter = options.abandonAfterMs ?? MOVE_ABANDON_MS;
  const slowLimit = options.slowLimitMs ?? MOVE_SLOW_LIMIT_MS;
  let move: OpenMove | null = null;
  let lastPressAt: number | null = null;
  let swipedAway = false;
  let current: string | null = null;
  let currentAddress: string | null = null;
  let inFlight = 0;
  let filesInFlight = 0;

  // Lazy: an open move past its limit is dropped by the next event that
  // reads it, so the timer needs no timer of its own.
  const live = (): OpenMove | null => {
    if (move) {
      const limit = move.kept ? slowLimit : abandonAfter;
      if (options.now() - move.pressedAt > limit) move = null;
    }
    return move;
  };
  const start = (pressedAt: number, swiped = false): void => {
    move = {
      pressedAt,
      respondedAt: null,
      from: current,
      pageRequests: 0,
      apiReads: 0,
      apiFailed: 0,
      fileReads: 0,
      fileFailed: 0,
      kept: false,
      swiped,
      reloaded: false,
    };
  };

  return {
    press() {
      const at = options.now();
      lastPressAt = at;
      // A touch after the page has answered (a scroll, an impatient second
      // tap) is part of the move under way, not a new one, so the clock and
      // the counts run from the first press: a slow move is never reported
      // fast. A press nothing answered yet (a tap that moved nothing) is
      // replaced.
      if (live()?.respondedAt != null) return;
      start(at);
    },
    swiping(away) {
      swipedAway = away;
    },
    resume(waitedMs, from) {
      start(options.now() - waitedMs);
      // Kept from the start: the wait is real, however long the load took.
      if (move) Object.assign(move, { from, kept: true, reloaded: true });
    },
    responded() {
      const open = live();
      if (open && open.respondedAt === null) open.respondedAt = options.now();
    },
    movedOn() {
      if (swipedAway) {
        swipedAway = false;
        start(options.now(), true);
        return;
      }
      const open = live();
      // A press nothing answered yet: this address is its answer.
      if (!open || open.respondedAt === null) return;
      if (lastPressAt !== null && lastPressAt > open.pressedAt) {
        start(lastPressAt);
      }
    },
    keep() {
      const open = live();
      if (open) open.kept = true;
    },
    cancel() {
      move = null;
    },
    pageRequest() {
      const open = live();
      if (open) open.pageRequests += 1;
    },
    apiRead() {
      const open = live();
      if (open) open.apiReads += 1;
      inFlight += 1;
      let answered = false;
      return (ok) => {
        if (answered) return;
        answered = true;
        inFlight -= 1;
        // Counted on the move it went out in, even once the timer has let
        // that move go: a stall watch may still be reading it.
        if (!ok && open) open.apiFailed += 1;
      };
    },
    inFlight: () => inFlight,
    fileRead() {
      const open = live();
      if (open) open.fileReads += 1;
      filesInFlight += 1;
      let answered = false;
      return (ok) => {
        if (answered) return;
        answered = true;
        filesInFlight -= 1;
        if (!ok && open) open.fileFailed += 1;
      };
    },
    filesInFlight: () => filesInFlight,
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
        swiped: open.swiped,
        reloaded: open.reloaded,
      });
    },
    readdressed(from, to) {
      if (currentAddress === from) currentAddress = to;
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
    "move.swiped": move.swiped,
    "move.reloaded": move.reloaded,
  };
}

/** A stall report this late was made by a thread too busy for its timers. */
const STALL_BUSY_MS = 1_000;

/** A count as a tag: whole, and capped so the tag keeps few values. */
const capped = (count: number, cap: number): string =>
  String(Math.min(Math.max(Math.round(count), 0), cap));

/**
 * A stall as both apps send it to Sentry (#8053): one issue per screen, so a
 * repeat is a count on that issue and an alert rule can read it
 * (`frapp-internal/alerts/stalled-screens.mdx`). Screen names only. Everything rides as a
 * tag: the apps' `beforeSend` scrubber drops an event's `extra` and custom
 * contexts (`sentry-scrubbing.ts`), so a number sent there never arrives.
 * The numbers are whole seconds, capped, to keep each tag to few values.
 */
export function stallReport(stall: StallRecord): {
  message: string;
  fingerprint: string[];
  tags: Record<string, string>;
} {
  return {
    message: `Screen stalled on loading: ${stall.to} (${stall.cause})`,
    fingerprint: ["screen-stall", stall.to],
    tags: {
      stall: "screen",
      "stall.cause": stall.cause,
      "stall.screen": stall.to,
      "stall.from": stall.from ?? "launch",
      "stall.outcome": stall.outcome,
      "stall.busy": stall.lateMs >= STALL_BUSY_MS ? "yes" : "no",
      "stall.waited_s": capped(stall.waitedMs / 1000, 120),
      "stall.late_s": capped(stall.lateMs / 1000, 120),
      "stall.api_reads": capped(stall.apiReads, 50),
      "stall.api_pending": capped(stall.apiPending, 50),
      "stall.api_failed": capped(stall.apiFailed, 50),
      "stall.file_reads": capped(stall.fileReads, 50),
      "stall.file_pending": capped(stall.filePending, 50),
      "stall.file_failed": capped(stall.fileFailed, 50),
    },
  };
}

/**
 * A screen name as the marker gives it, checked: lower-case words of letters
 * and `-`, joined by `/`, and `[param]` templates; no digits, so an id or a
 * name can't ride along in one by mistake.
 */
export function isMoveScreenName(name: string): boolean {
  return /^([a-z][a-z-]*|\[[a-z]+\])(\/([a-z][a-z-]*|\[[a-z]+\]))*$/.test(name);
}

/**
 * When a screen's content is there (#7604): the screen's marker arms it with
 * its name, and each skeleton on show holds it open, so the content is there
 * at the first frame after the marker is armed with no skeleton left. One
 * rule for every screen, kept by the shared `Skeleton` (`@repo/ui`), instead of a ready flag per screen. `seenBefore` is whether
 * no skeleton was showing when the marker armed: the screen drew from what
 * the app already had.
 */
export interface ContentGate {
  /** A skeleton is showing; call what it returns when it goes. */
  hold: () => () => void;
  /**
   * A screen's marker: it is now the screen being opened. `unmarked` is the
   * address without what the screen takes off it once it has acted on it (the
   * message a link goes to): nobody goes anywhere as one of those goes.
   */
  arm: (screen: string, address: string, unmarked?: string) => void;
  /**
   * The app left the foreground (the phone's app state, the web's tab). A
   * wait already past the stall limit is reported; after that nobody is
   * waiting, so the open move and its stall check are dropped.
   */
  away: () => void;
  /**
   * The app is covered but not gone (#8162): on the phone, iOS's Control
   * Center, the notification shade, the app switcher or a system sheet. The
   * wait is paused and its move kept; nothing is reported while nobody can
   * see the screen. One already past the stall limit is reported when the
   * cover ends, whichever way (`uncovered`, `away`, the content).
   */
  covered: () => void;
  /**
   * The app is in view again: a paused wait resumes, its limit pushed back
   * by the time it was covered, so only the seconds someone could see it
   * count toward the stall.
   */
  uncovered: () => void;
}

/**
 * A screen a press opened that was still loading {@link MOVE_STALL_MS} after
 * it came up (#8053). Screen names only, like a move.
 */
export interface StallRecord {
  /** The screen the member was on, or `null` at launch. */
  from: string | null;
  /** The screen that was loading. */
  to: string;
  /** Press to this report: what the member waited in all. */
  waitedMs: number;
  /**
   * How the wait stood when it was reported: `loading` (the check ran with
   * the skeleton still up), `showed` (the content arrived first, late) or
   * `left` (the member went elsewhere, or left the app, first).
   */
  outcome: "loading" | "showed" | "left";
  /**
   * How long after the stall limit the report was made. The limit runs from
   * when the screen came up, and the check is a timer due at it, so more
   * than a moment here means the app's own thread was too busy to run it (a
   * draw loop, as on 2026-12-15, when 12 ms timers ran 5 to 45 s late); near
   * zero means the screen was waiting on the network.
   */
  lateMs: number;
  /** API requests sent while waiting. */
  apiReads: number;
  /**
   * API reads in flight when the report was made, from this move or an
   * earlier one it may be waiting on (a prefetch) (#8162).
   */
  apiPending: number;
  /** Reads this move sent that failed (#8162): a retry may be waiting. */
  apiFailed: number;
  /** The same three for files read straight from storage (#9236). */
  fileReads: number;
  filePending: number;
  fileFailed: number;
  /**
   * What held the screen (#8162), read in this order: `app`, the check ran
   * {@link STALL_BUSY_MS} or more late (the app's own thread was too busy);
   * `network`, it ran on time with a read in flight or one of the move's
   * reads failed (for `showed`, the move sent any read: they were answered
   * by the time the content came), API reads and files alike; `screen`, none
   * of those, so nothing the timer was told of held it: the screen itself, or
   * a read it can't see (Supabase direct, a token refresh, a photo).
   */
  cause: StallCause;
}

/** What held a stalled screen (#8162). */
export type StallCause = "app" | "network" | "screen";

type StallReads = Pick<
  StallRecord,
  | "apiReads"
  | "apiPending"
  | "apiFailed"
  | "fileReads"
  | "filePending"
  | "fileFailed"
>;

/** The cause, from how late the check ran and the move's reads. */
function stallCause(
  outcome: StallRecord["outcome"],
  lateMs: number,
  reads: StallReads,
): StallCause {
  if (lateMs >= STALL_BUSY_MS) return "app";
  const waiting = reads.apiPending + reads.filePending;
  const failed = reads.apiFailed + reads.fileFailed;
  if (waiting > 0 || failed > 0) return "network";
  const sent = reads.apiReads + reads.fileReads;
  return outcome === "showed" && sent > 0 ? "network" : "screen";
}

/** What the gate needs to watch for a stalled screen. */
export interface StallWatch {
  now: () => number;
  /** Runs `run` after `ms`; what it returns cancels it. */
  later: (run: () => void, ms: number) => () => void;
  onStall: (stall: StallRecord) => void;
  /**
   * True while a wait is not the app's to report (the device is offline).
   * Asked before a report is counted against the run's allowance.
   */
  skip?: () => boolean;
  /** Defaults to {@link MOVE_STALL_MS}. */
  afterMs?: number;
  /** Defaults to {@link MOVE_STALL_REPORTS_PER_RUN}. */
  reportsPerRun?: number;
}

/** Whether an address only lost something of `was`. */
function isRestOf(address: string, was: string): boolean {
  const had = was.split(/[?&]/);
  return address.split(/[?&]/).every((part) => had.includes(part));
}

export function createContentGate(
  timer: Pick<
    MoveTimer,
    | "content"
    | "readdressed"
    | "responded"
    | "movedOn"
    | "keep"
    | "cancel"
    | "open"
    | "inFlight"
    | "filesInFlight"
  >,
  nextFrame: (run: () => void) => void,
  stall?: StallWatch,
): ContentGate {
  let holds = 0;
  let pending: {
    screen: string;
    address: string;
    seenBefore: boolean;
  } | null = null;
  let waiting = false;
  let armedAddress: string | null = null;
  let armedUnmarked: string | null = null;

  // The stall watch (#8053). One open move is watched at a time, by its
  // press; its numbers are kept here because the timer forgets a move on its
  // own clock, and the check below can run long after it was due. The limit
  // runs from `since`, when the move's screen came up loading, not from the
  // press: a press the page took seconds to answer (a save, then the move)
  // is a slow answer, which the move's own `responseMs` carries, and an
  // older press this screen was not opened by must not date its wait.
  const stallAfter = stall?.afterMs ?? MOVE_STALL_MS;
  let reportsLeft = stall?.reportsPerRun ?? MOVE_STALL_REPORTS_PER_RUN;
  // The move itself is kept too: the timer lets a kept move go 60 s after
  // its press, and a wait paused while the app was covered can outlast that.
  let watched: {
    pressedAt: number;
    from: string | null;
    since: number;
    move: Readonly<OpenMove>;
  } | null = null;
  let reported = false;
  let cancelCheck: (() => void) | null = null;
  // When the app was covered (#8162), while it still is: the watched wait is
  // paused, and its `since` moves on by the covered time when it is in view.
  let coveredAt: number | null = null;
  const unwatch = () => {
    cancelCheck?.();
    cancelCheck = null;
    watched = null;
    reported = false;
  };
  /** Reports the watched wait once, if its screen has loaded past the limit. */
  const report = (
    outcome: StallRecord["outcome"],
    move: Readonly<OpenMove> | null | undefined = watched?.move,
  ) => {
    if (!stall || !watched || !pending || reported) return;
    const at = stall.now();
    // While the app is covered the wait is paused at the moment it was: the
    // content showing then, or the member leaving, reports nothing new.
    const lateMs = (coveredAt ?? at) - watched.since - stallAfter;
    if (lateMs < 0) return;
    reported = true;
    if (stall.skip?.() || reportsLeft <= 0) return;
    reportsLeft -= 1;
    const reads = {
      apiReads: move?.apiReads ?? 0,
      apiPending: timer.inFlight(),
      apiFailed: move?.apiFailed ?? 0,
      fileReads: move?.fileReads ?? 0,
      filePending: timer.filesInFlight(),
      fileFailed: move?.fileFailed ?? 0,
    };
    stall.onStall({
      from: watched.from,
      to: pending.screen,
      waitedMs: at - watched.pressedAt,
      outcome,
      lateMs,
      ...reads,
      cause: stallCause(outcome, lateMs, reads),
    });
  };
  /** The stall check, due when the watched wait reaches the limit. */
  const arm = (ms: number) => {
    if (!stall) return;
    cancelCheck = stall.later(() => {
      cancelCheck = null;
      if (holds > 0) report("loading");
    }, ms);
  };
  /** Watches the open move from when a screen is armed with a skeleton up. */
  const watch = () => {
    if (!stall || !pending || holds === 0) return;
    const open = timer.open();
    if (!open || watched?.pressedAt === open.pressedAt) return;
    unwatch();
    timer.keep();
    // A screen that comes up while the app is covered starts its wait when
    // the app is in view again.
    const at = stall.now();
    watched = {
      pressedAt: open.pressedAt,
      from: open.from,
      since: coveredAt ?? at,
      move: open,
    };
    if (coveredAt === null) arm(stallAfter);
  };

  const settle = () => {
    if (!pending || holds > 0 || waiting) return;
    waiting = true;
    nextFrame(() => {
      waiting = false;
      if (!pending || holds > 0) return;
      // The content is here. If the check never got to run before it (a
      // thread too busy for its timers), the wait is reported now.
      report("showed");
      unwatch();
      const { screen, address, seenBefore } = pending;
      pending = null;
      timer.content(screen, { seenBefore, address });
      getRecorder()?.screenShown();
    });
  };
  return {
    hold() {
      // A skeleton showing is the page answering a press.
      timer.responded();
      holds += 1;
      watch();
      let released = false;
      return () => {
        if (released) return;
        released = true;
        holds -= 1;
        settle();
      };
    },
    arm(screen, address, unmarked = address) {
      if (
        armedAddress !== null &&
        address !== armedAddress &&
        unmarked === armedUnmarked &&
        isRestOf(address, armedAddress)
      ) {
        if (pending) pending.address = address;
        timer.readdressed(armedAddress, address);
        // So that the same link again is a move again.
        armedAddress = address;
        return;
      }
      armedUnmarked = unmarked;
      if (address !== armedAddress) {
        const before = timer.open();
        timer.movedOn();
        if (timer.open()?.pressedAt !== before?.pressedAt) {
          // The member went elsewhere before the screen they opened showed
          // its content: that wait is reported if it was a stall, with the
          // reads of the move they left, and never counted into the screen
          // they went to.
          report("left", before);
          unwatch();
        }
        // A new address is the page answering a press; a marker remounting
        // on the same one isn't.
        timer.responded();
        const open = timer.open();
        getRecorder()?.screenOpened(
          screen,
          open && stall ? stall.now() - open.pressedAt : 0,
        );
      }
      armedAddress = address;
      pending = { screen, address, seenBefore: holds === 0 };
      watch();
      settle();
    },
    away() {
      report("left");
      unwatch();
      timer.cancel();
      coveredAt = null;
    },
    covered() {
      if (!stall || coveredAt !== null) return;
      coveredAt = stall.now();
      // The check waits for the app to be in view again. A wait already
      // past the limit (a check a busy thread has not run yet) is still
      // reported however the cover ends: as `loading` the moment the app is
      // in view, `left` if it goes to the background (iOS passes through
      // here on its way there), `showed` if the content comes first.
      cancelCheck?.();
      cancelCheck = null;
    },
    uncovered() {
      if (!stall || coveredAt === null) return;
      const at = stall.now();
      const coveredFor = at - coveredAt;
      coveredAt = null;
      if (!watched || reported) return;
      watched.since = Math.min(watched.since + coveredFor, at);
      arm(Math.max(watched.since + stallAfter - at, 0));
    },
  };
}
