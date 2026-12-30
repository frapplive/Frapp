import { afterEach, describe, expect, it } from "vitest";
import {
  MOVE_ABANDON_MS,
  MOVE_SLOW_LIMIT_MS,
  MOVE_STALL_MS,
  MOVE_STALL_REPORTS_PER_RUN,
  createContentGate,
  createMoveTimer,
  isMoveScreenName,
  moveSpanAttributes,
  stallReport,
  type MoveRecord,
  type StallRecord,
} from "./move-timer";
import { type Recorder, setRecorder } from "./recorder";
import { createNoPseudonymScrubHooks } from "./sentry-scrub-hooks";

function timer() {
  let clock = 1_000;
  const moves: MoveRecord[] = [];
  const t = createMoveTimer({ now: () => clock, onMove: (m) => moves.push(m) });
  return {
    t,
    moves,
    tick: (ms: number) => {
      clock += ms;
    },
  };
}

describe("createMoveTimer (#7604)", () => {
  it("times a press to its first frame and to the content, with the counts", () => {
    const { t, moves, tick } = timer();
    t.content("chat", { seenBefore: false, address: "/chat" });
    t.press();
    tick(16);
    t.responded();
    tick(4);
    t.responded(); // only the first frame counts
    t.pageRequest();
    t.apiRead();
    t.apiRead();
    tick(80);
    t.content("settings/[page]", {
      seenBefore: false,
      address: "/settings/[page]",
    });
    expect(moves).toEqual([
      {
        from: "chat",
        to: "settings/[page]",
        responseMs: 16,
        contentMs: 100,
        seenBefore: false,
        pageRequests: 1,
        apiReads: 2,
        swiped: false,
        reloaded: false,
      },
    ]);
    expect(t.current()).toBe("settings/[page]");
    expect(t.open()).toBeNull();
  });

  it("counts nothing outside a move, and a screen's first report only sets where the next starts", () => {
    const { t, moves } = timer();
    t.apiRead();
    t.pageRequest();
    t.responded();
    t.content("chat", { seenBefore: true, address: "/chat" });
    expect(moves).toEqual([]);
    t.press();
    t.content("events", { seenBefore: true, address: "/events" });
    expect(moves[0]).toMatchObject({
      from: "chat",
      to: "events",
      apiReads: 0,
      responseMs: 0,
    });
  });

  it("drops a move nobody reports in time as abandoned, never as slow", () => {
    const { t, moves, tick } = timer();
    t.content("chat", { seenBefore: false, address: "/chat" });
    t.press();
    tick(MOVE_ABANDON_MS + 1);
    t.apiRead();
    t.content("events", { seenBefore: false, address: "/events" });
    expect(moves).toEqual([]);
    expect(t.current()).toBe("events");
  });

  it("ends a move to the same screen at a new address, with no frame seen before the content", () => {
    const { t, moves, tick } = timer();
    t.content("chat/channel", { seenBefore: true, address: "/chat?channel=a" });
    t.press();
    tick(30);
    t.content("chat/channel", { seenBefore: true, address: "/chat?channel=b" });
    expect(moves[0]).toMatchObject({
      from: "chat/channel",
      to: "chat/channel",
      responseMs: 30,
      contentMs: 30,
    });
  });

  it("ignores the current address reporting again before anything answered the press", () => {
    const { t, moves, tick } = timer();
    t.content("chat", { seenBefore: false, address: "/chat" });
    t.press();
    tick(5);
    t.content("chat", { seenBefore: true, address: "/chat" });
    expect(moves).toEqual([]);
    tick(5);
    t.responded();
    t.content("chat/channel", { seenBefore: false, address: "/chat/channel" });
    expect(moves).toHaveLength(1);
  });

  it("restarts the clock on a second press only while nothing answered the first", () => {
    const { t, moves, tick } = timer();
    t.press();
    t.apiRead();
    tick(50);
    t.press();
    tick(10);
    t.content("events", { seenBefore: false, address: "/events" });
    expect(moves[0]).toMatchObject({ contentMs: 10, apiReads: 0 });
  });

  it("keeps the first press's clock through a touch after the page answered", () => {
    const { t, moves, tick } = timer();
    t.press();
    tick(40);
    t.responded();
    t.apiRead();
    tick(1_000);
    t.press(); // a scroll, or an impatient second tap
    tick(960);
    t.content("events", { seenBefore: false, address: "/events" });
    expect(moves[0]).toMatchObject({
      responseMs: 40,
      contentMs: 2_000,
      apiReads: 1,
    });
  });

  it("keeps a move whose screen is loading past the abandon limit, and sends it as slow (#8053)", () => {
    const { t, moves, tick } = timer();
    t.press();
    tick(40);
    t.responded();
    t.keep();
    tick(MOVE_ABANDON_MS + 5_000);
    t.content("chat/channel", { seenBefore: false, address: "/chat/a" });
    expect(moves[0]).toMatchObject({
      to: "chat/channel",
      contentMs: MOVE_ABANDON_MS + 5_040,
    });
  });

  it("drops even a kept move past the slow limit", () => {
    const { t, moves, tick } = timer();
    t.press();
    t.responded();
    t.keep();
    tick(MOVE_SLOW_LIMIT_MS + 1);
    t.content("chat/channel", { seenBefore: false, address: "/chat/a" });
    expect(moves).toEqual([]);
  });

  it("starts over from a later press when the page moves on, and only then", () => {
    const { t, moves, tick } = timer();
    t.press();
    tick(100);
    t.responded();
    t.movedOn(); // a redirect: no later press, the first one still counts
    tick(2_900);
    t.press(); // Back, out of a screen still loading
    tick(50);
    t.movedOn();
    t.responded();
    tick(50);
    t.content("chat", { seenBefore: true, address: "/chat/home" });
    expect(moves[0]).toMatchObject({
      to: "chat",
      responseMs: 50,
      contentMs: 100,
    });
  });

  it("starts over from a later press however long the page took to move on", () => {
    const { t, moves, tick } = timer();
    t.press();
    tick(100);
    t.responded();
    tick(3_000);
    t.press(); // Back, answered seconds late by a thread too busy to draw
    tick(4_000);
    t.movedOn();
    tick(100);
    t.content("chat", { seenBefore: true, address: "/chat/home" });
    expect(moves[0]).toMatchObject({ to: "chat", contentMs: 4_100 });
  });

  it("times what a swipe back brought from its arrival, never from the finger", () => {
    const { t, moves, tick } = timer();
    t.press();
    tick(20);
    t.swiping(true);
    tick(1_000); // the finger, then the slide
    t.press(); // a touch on the list already in view changes nothing
    tick(900);
    t.movedOn();
    t.responded();
    tick(30);
    t.content("chat", { seenBefore: true, address: "/chat/home" });
    expect(moves[0]).toMatchObject({
      responseMs: 0,
      contentMs: 30,
      swiped: true,
    });
    // The next press is a press again.
    t.press();
    tick(50);
    t.movedOn();
    t.responded();
    t.content("events", { seenBefore: true, address: "/events" });
    expect(moves[1]).toMatchObject({ responseMs: 50, swiped: false });
  });

  it("times a swipe out of a screen still loading from its arrival too", () => {
    const { t, moves, tick } = timer();
    t.press();
    tick(100);
    t.responded();
    t.keep();
    tick(3_000);
    t.press();
    t.swiping(true);
    tick(900);
    t.movedOn();
    t.responded();
    tick(30);
    t.content("chat", { seenBefore: true, address: "/chat/home" });
    expect(moves).toHaveLength(1);
    expect(moves[0]).toMatchObject({ contentMs: 30, swiped: true });
  });

  it("still counts a press's wait after a swipe that was let go", () => {
    const { t, moves, tick } = timer();
    t.press();
    t.swiping(true);
    tick(300);
    t.swiping(false);
    t.press();
    tick(2_000);
    t.movedOn();
    t.responded();
    t.content("chat", { seenBefore: true, address: "/chat/home" });
    expect(moves[0]).toMatchObject({ responseMs: 2_000, swiped: false });
  });

  it("forgets the open move when the app goes away", () => {
    const { t, moves, tick } = timer();
    t.press();
    t.responded();
    t.cancel();
    tick(200);
    t.content("events", { seenBefore: false, address: "/events" });
    expect(moves).toEqual([]);
    expect(t.open()).toBeNull();
  });
});

describe("page fetches read from the app's record", () => {
  it("counts only those that started before the page answered", () => {
    let clock = 0;
    const moves: MoveRecord[] = [];
    const starts = [5, 30, 90];
    const t = createMoveTimer({
      now: () => clock,
      onMove: (m) => moves.push(m),
      pageRequestsDuring: (start, end) =>
        starts.filter((at) => at >= start && at < end).length,
    });
    clock = 10;
    t.press();
    clock = 60;
    t.responded();
    clock = 120;
    t.content("events", { seenBefore: false, address: "/events" });
    expect(moves[0]?.pageRequests).toBe(1);
  });
});

describe("a press that loaded the whole app again", () => {
  it("is timed from the press on the page before, however long the load took", () => {
    const moves: MoveRecord[] = [];
    let clock = 900;
    const t = createMoveTimer({
      now: () => clock,
      onMove: (move) => moves.push(move),
    });
    t.resume(MOVE_ABANDON_MS + 2_000, "chat/channel");
    t.responded();
    clock = 1_000;
    t.content("settings", { seenBefore: false, address: "/settings" });
    expect(moves[0]).toMatchObject({
      from: "chat/channel",
      to: "settings",
      responseMs: MOVE_ABANDON_MS + 2_000,
      contentMs: MOVE_ABANDON_MS + 2_100,
      reloaded: true,
    });

    t.press();
    clock = 1_050;
    t.content("events", { seenBefore: true, address: "/events" });
    expect(moves[1]).toMatchObject({ contentMs: 50, reloaded: false });
  });
});

describe("moveSpanAttributes", () => {
  it("carries the move and nothing about a member", () => {
    expect(
      moveSpanAttributes({
        from: null,
        to: "chat",
        responseMs: 40,
        contentMs: 120,
        seenBefore: true,
        pageRequests: 0,
        apiReads: 1,
        swiped: false,
        reloaded: false,
      }),
    ).toEqual({
      "move.from": "launch",
      "move.to": "chat",
      "move.response_ms": 40,
      "move.content_ms": 120,
      "move.seen_before": true,
      "move.page_requests": 0,
      "move.api_reads": 1,
      "move.swiped": false,
      "move.reloaded": false,
    });
  });
});

describe("isMoveScreenName", () => {
  it("takes route templates and refuses anything that could hold an id or a name", () => {
    expect(isMoveScreenName("settings/[page]")).toBe(true);
    expect(isMoveScreenName("chat/channel")).toBe(true);
    expect(isMoveScreenName("chat/1f0c")).toBe(false);
    expect(isMoveScreenName("Chat")).toBe(false);
    expect(isMoveScreenName("chat/a b")).toBe(false);
    expect(isMoveScreenName("chat?channel=x")).toBe(false);
  });
});

describe("createContentGate (#7604)", () => {
  function gate() {
    const frames: (() => void)[] = [];
    const seen: [string, boolean][] = [];
    let answered = 0;
    const g = createContentGate(
      {
        content: (screen, { seenBefore }) => seen.push([screen, seenBefore]),
        responded: () => (answered += 1),
        movedOn: () => undefined,
        keep: () => undefined,
        cancel: () => undefined,
        readdressed: () => undefined,
        open: () => null,
      },
      (run) => frames.push(run),
    );
    const flush = () => {
      while (frames.length) frames.shift()!();
    };
    return { g, seen, flush, answered: () => answered };
  }

  it("takes a skeleton or a new address as the page answering, not a marker remounting", () => {
    const { g, answered } = gate();
    g.arm("chat", "/chat");
    expect(answered()).toBe(1);
    g.arm("chat", "/chat");
    expect(answered()).toBe(1);
    g.hold();
    expect(answered()).toBe(2);
  });

  it("reports a screen with no skeleton at the next frame, as seen before", () => {
    const { g, seen, flush } = gate();
    g.arm("events", "/events");
    expect(seen).toEqual([]);
    flush();
    expect(seen).toEqual([["events", true]]);
  });

  it("waits for every skeleton to go, and says it wasn't seen before", () => {
    const { g, seen, flush } = gate();
    const a = g.hold();
    const b = g.hold();
    g.arm("settings/members", "/settings/members");
    flush();
    a();
    a(); // letting go twice counts once
    flush();
    expect(seen).toEqual([]);
    b();
    flush();
    expect(seen).toEqual([["settings/members", false]]);
  });

  it("a skeleton that shows again before the frame holds the report", () => {
    const { g, seen, flush } = gate();
    g.arm("chat", "/chat");
    const again = g.hold();
    flush();
    expect(seen).toEqual([]);
    again();
    flush();
    expect(seen).toEqual([["chat", true]]);
  });

  it("a later marker replaces one still waiting", () => {
    const { g, seen, flush } = gate();
    const held = g.hold();
    g.arm("chat", "/chat");
    g.arm("events", "/events");
    held();
    flush();
    expect(seen).toEqual([["events", false]]);
  });
});

describe("the stall watch (#8053)", () => {
  /** A real timer under a real gate, on a clock and a timer queue the test drives. */
  function app(options: { reportsPerRun?: number; skip?: () => boolean } = {}) {
    let clock = 1_000;
    const moves: MoveRecord[] = [];
    const stalls: StallRecord[] = [];
    const frames: (() => void)[] = [];
    let timers: { at: number; run: () => void }[] = [];
    const t = createMoveTimer({
      now: () => clock,
      onMove: (m) => moves.push(m),
    });
    const g = createContentGate(t, (run) => frames.push(run), {
      now: () => clock,
      later: (run, ms) => {
        const timer = { at: clock + ms, run };
        timers.push(timer);
        return () => {
          timers = timers.filter((other) => other !== timer);
        };
      },
      onStall: (stall) => stalls.push(stall),
      ...options,
    });
    const frame = () => {
      while (frames.length) frames.shift()!();
    };
    /** Time passes and the timers due run, as on a thread with time for them. */
    const tick = (ms: number) => {
      clock += ms;
      for (const timer of timers.filter((due) => due.at <= clock)) {
        timers = timers.filter((other) => other !== timer);
        timer.run();
      }
    };
    /** Time passes with the thread too busy to run any timer (a draw loop). */
    const starve = (ms: number) => {
      clock += ms;
    };
    /** A press that opens `screen` with its skeleton up; returns the release. */
    const open = (screen: string, address: string) => {
      t.press();
      const release = g.hold();
      g.arm(screen, address);
      frame();
      return release;
    };
    return { t, g, moves, stalls, frame, tick, starve, open };
  }

  describe("the app's recorder", () => {
    afterEach(() => setRecorder(null));

    it("hears each screen open, and its content", () => {
      const heard: unknown[][] = [];
      const hears =
        (what: string) =>
        (...args: unknown[]) =>
          void heard.push([what, ...args]);
      setRecorder({
        screenOpened: hears("opened"),
        screenShown: hears("shown"),
      } as unknown as Recorder);
      const { g, t, tick, frame } = app();
      // The app opening: nobody pressed anything.
      g.arm("chat", "/chat");
      frame();
      t.press();
      tick(120);
      const release = g.hold();
      g.arm("chat/channel", "/chat/a");
      tick(300);
      release();
      frame();
      // Its marker drawing again is no new screen.
      g.arm("chat/channel", "/chat/a");
      frame();
      expect(heard.map(([what, ...args]) => [what, ...args].join(" "))).toEqual(
        ["opened chat 0", "shown", "opened chat/channel 120", "shown", "shown"],
      );
    });

    it("hears nothing when a screen takes a mark off its own address, and does when the mark is back", () => {
      const heard: string[] = [];
      setRecorder({
        screenOpened: (name: string) => heard.push(name),
        screenShown: () => undefined,
      } as unknown as Recorder);
      const { g, t, moves, frame, tick } = app();
      const link = () =>
        g.arm("chat/channel", "/chat?a&message=9&new=1", "/chat?a");
      const off = () => {
        // One, then the other.
        g.arm("chat/channel", "/chat?a&message=9", "/chat?a");
        g.arm("chat/channel", "/chat?a");
      };
      /** Its marker draws again after a press: no page was gone to. */
      const again = () => {
        t.press();
        g.arm("chat/channel", "/chat?a");
        frame();
      };
      g.arm("tasks", "/tasks");
      frame();
      t.press();
      link();
      // Its content came first.
      frame();
      off();
      again();
      expect(heard).toEqual(["tasks", "chat/channel"]);
      expect(moves.map(({ to }) => to)).toEqual(["chat/channel"]);

      g.arm("events", "/events");
      frame();
      t.press();
      link();
      // The marks went first.
      off();
      frame();
      again();
      expect(heard.slice(2)).toEqual(["events", "chat/channel"]);
      expect(moves.map(({ to }) => to).slice(1)).toEqual([
        "events",
        "chat/channel",
      ]);

      // Going while a press waits for its page, they don't answer that one.
      link();
      frame();
      tick(1_000);
      t.press();
      off();
      expect(t.open()?.respondedAt).toBeNull();
      g.arm("chat/channel", "/chat?b", "/chat?b");
      expect(heard.slice(4)).toEqual(["chat/channel", "chat/channel"]);
    });
  });

  it("says nothing about a screen that shows its content in time", () => {
    const { stalls, moves, open, tick, frame } = app();
    const release = open("chat/channel", "/chat/a");
    tick(800);
    release();
    frame();
    tick(MOVE_STALL_MS * 3);
    expect(stalls).toEqual([]);
    expect(moves[0]).toMatchObject({ to: "chat/channel", contentMs: 800 });
  });

  it("reports a screen still loading at the limit, once, on time", () => {
    const { stalls, moves, open, tick, t } = app();
    t.content("chat", { seenBefore: true, address: "/chat" });
    const release = open("chat/channel", "/chat/a");
    t.apiRead();
    tick(MOVE_STALL_MS - 1);
    expect(stalls).toEqual([]);
    tick(1);
    expect(stalls).toEqual([
      {
        from: "chat",
        to: "chat/channel",
        waitedMs: MOVE_STALL_MS,
        outcome: "loading",
        lateMs: 0,
        apiReads: 1,
        apiPending: 1,
        apiFailed: 0,
        fileReads: 0,
        filePending: 0,
        fileFailed: 0,
        cause: "network",
      },
    ]);
    tick(60_000);
    release();
    expect(stalls).toHaveLength(1);
    expect(moves).toEqual([]);
  });

  it("sends the late content as a slow move after its report", () => {
    const { stalls, moves, open, tick, frame } = app();
    const release = open("chat/channel", "/chat/a");
    tick(MOVE_ABANDON_MS + 4_000);
    release();
    frame();
    expect(stalls).toHaveLength(1);
    expect(moves[0]).toMatchObject({
      to: "chat/channel",
      contentMs: MOVE_ABANDON_MS + 4_000,
    });
  });

  // 2026-12-15, #8051: a draw loop kept the phone's thread so busy that its
  // 12 ms timers ran 5 to 45 s late. The check's own timer runs late too.
  it("reports the content arriving late when the thread was too busy to run the check", () => {
    const { stalls, moves, open, starve, frame } = app();
    const release = open("chat/channel", "/chat/a");
    starve(9_400);
    release();
    frame();
    expect(stalls).toEqual([
      expect.objectContaining({
        to: "chat/channel",
        outcome: "showed",
        waitedMs: 9_400,
        lateMs: 4_400,
      }),
    ]);
    expect(moves[0]).toMatchObject({ contentMs: 9_400 });
  });

  it("reports the check running late on a busy thread with how late it ran", () => {
    const { stalls, open, starve, tick } = app();
    open("chat/channel", "/chat/a");
    starve(44_000);
    tick(1_000); // the thread gets a turn at last
    expect(stalls).toEqual([
      expect.objectContaining({
        outcome: "loading",
        waitedMs: 45_000,
        lateMs: 40_000,
      }),
    ]);
  });

  it("reports backing out of a screen that stalled, and times the way back from the Back press", () => {
    const { t, g, stalls, moves, open, starve, frame } = app();
    g.arm("chat", "/chat");
    frame();
    const release = open("chat/channel", "/chat/a");
    t.apiRead();
    t.apiRead();
    starve(7_000);
    t.press(); // Back
    starve(100);
    release(); // the channel's skeleton leaves with its screen
    g.arm("chat", "/chat");
    frame();
    expect(stalls).toEqual([
      {
        from: "chat",
        to: "chat/channel",
        outcome: "left",
        waitedMs: 7_100,
        lateMs: 2_100,
        apiReads: 2, // the reads of the open they left, not of the way back
        apiPending: 2,
        apiFailed: 0,
        fileReads: 0,
        filePending: 0,
        fileFailed: 0,
        cause: "app",
      },
    ]);
    // Chat home was already the screen showing, so the way back ends nothing,
    // and above all is not sent as a 7 s move to chat.
    expect(moves).toEqual([]);
  });

  it("does not count the wait on a screen left early into the screen gone to", () => {
    const { t, g, stalls, moves, open, tick, frame } = app();
    const releaseA = open("chat/channel", "/chat/a");
    tick(3_000);
    t.press(); // another row
    tick(50);
    releaseA();
    const releaseB = g.hold();
    g.arm("chat/channel", "/chat/b");
    tick(400);
    releaseB();
    frame();
    expect(stalls).toEqual([]);
    expect(moves[0]).toMatchObject({ to: "chat/channel", contentMs: 450 });
    tick(MOVE_STALL_MS * 2);
    expect(stalls).toEqual([]);
  });

  it("still reports a screen a swipe brought that hangs, timed from its arrival", () => {
    const { t, g, stalls, frame, tick } = app();
    g.arm("chat/channel", "/chat/a");
    frame();
    t.press();
    t.swiping(true);
    tick(1_900);
    g.hold();
    g.arm("chat", "/chat");
    frame();
    tick(MOVE_STALL_MS - 1);
    expect(stalls).toEqual([]);
    tick(1);
    expect(stalls).toEqual([
      expect.objectContaining({
        to: "chat",
        outcome: "loading",
        waitedMs: MOVE_STALL_MS,
      }),
    ]);
  });

  it("follows a redirect on the first press's clock", () => {
    const { g, stalls, open, tick } = app();
    open("join", "/join");
    tick(1_000);
    g.arm("join/code", "/join/code"); // no press: the page moved itself on
    tick(MOVE_STALL_MS - 1_000);
    expect(stalls).toEqual([
      expect.objectContaining({
        to: "join/code",
        outcome: "loading",
        waitedMs: MOVE_STALL_MS,
      }),
    ]);
  });

  // The limit runs from when the screen came up loading, not from the press:
  // the review of #8053 found both of the next two cases missed or misdated.
  it("reports a screen the page took over the limit to open, timed from when it came up", () => {
    const { t, g, stalls, moves, tick, frame } = app();
    t.press(); // Save: 5.5 s of saving, then the page moves on
    tick(5_500);
    const release = g.hold();
    g.arm("events/event", "/events/a");
    frame();
    tick(MOVE_STALL_MS - 1);
    expect(stalls).toEqual([]);
    tick(1);
    expect(stalls).toEqual([
      expect.objectContaining({
        to: "events/event",
        outcome: "loading",
        waitedMs: 5_500 + MOVE_STALL_MS,
        lateMs: 0,
      }),
    ]);
    tick(1_000);
    release();
    frame();
    expect(moves[0]).toMatchObject({
      to: "events/event",
      responseMs: 5_500,
      contentMs: 5_500 + MOVE_STALL_MS + 1_000,
    });
  });

  it("does not date a screen's wait from an older press it was not opened by", () => {
    const { t, g, stalls, tick, frame } = app();
    g.arm("chat", "/chat");
    frame();
    t.press();
    t.responded(); // answered in place: the move stays open, nothing loading
    tick(1_000);
    const release = g.hold();
    g.arm("events", "/events"); // opened by nothing pressed (a link from outside)
    tick(4_200); // 5.2 s after that press, 4.2 s after the screen came up
    release();
    frame();
    tick(MOVE_STALL_MS * 3);
    expect(stalls).toEqual([]);
  });

  // #8051's thread was too busy to answer anything on time, a Back press
  // included: the stall must still name the screen that was backed out of.
  it("names the stalled screen when Back out of it is answered seconds late", () => {
    const { t, g, stalls, moves, open, starve, frame } = app();
    g.arm("chat", "/chat");
    frame();
    const release = open("chat/channel", "/chat/a");
    starve(7_000);
    t.press(); // Back
    starve(3_000); // the thread gets to it three seconds on
    release();
    g.arm("chat", "/chat");
    frame();
    expect(stalls).toEqual([
      expect.objectContaining({
        to: "chat/channel",
        outcome: "left",
        waitedMs: 10_000,
      }),
    ]);
    expect(moves).toEqual([]);
  });

  // The price of that rule, pinned: a touch on a loading screen that then
  // moves itself on reads as a new wait, so a hang after it is reported from
  // the second screen's own 5 s, not from the first press.
  it("starts a new wait when a loading screen moves itself on after a touch", () => {
    const { t, g, stalls, open, tick } = app();
    open("join", "/join");
    tick(2_000);
    t.press(); // a touch on the loading screen that moved nothing
    tick(2_000);
    g.arm("join/code", "/join/code"); // the page moved itself on
    tick(MOVE_STALL_MS - 1);
    expect(stalls).toEqual([]);
    tick(1);
    expect(stalls).toEqual([
      expect.objectContaining({
        to: "join/code",
        outcome: "loading",
        waitedMs: 2_000 + MOVE_STALL_MS,
        lateMs: 0,
      }),
    ]);
  });

  it("reports a stalled wait when the app goes away, then forgets it", () => {
    const { t, g, stalls, moves, open, starve, tick, frame } = app();
    const release = open("chat/channel", "/chat/a");
    starve(6_000);
    g.away();
    expect(stalls).toEqual([
      expect.objectContaining({ outcome: "left", waitedMs: 6_000 }),
    ]);
    tick(600_000); // back after ten minutes
    release();
    frame();
    expect(stalls).toHaveLength(1);
    expect(moves).toEqual([]);
    expect(t.open()).toBeNull();
  });

  it("says nothing when the app goes away before the limit, or comes back to a screen still loading", () => {
    const { g, stalls, moves, open, tick, frame } = app();
    const release = open("chat/channel", "/chat/a");
    tick(2_000);
    g.away();
    tick(600_000);
    release();
    frame();
    expect(stalls).toEqual([]);
    expect(moves).toEqual([]);
  });

  it("says nothing about a wait that is not the app's to report, and does not count it", () => {
    let offline = true;
    const { stalls, open, tick, frame } = app({
      reportsPerRun: 1,
      skip: () => offline,
    });
    const first = open("chat/channel", "/chat/a");
    tick(MOVE_STALL_MS);
    first();
    frame();
    expect(stalls).toEqual([]);
    offline = false;
    open("chat/channel", "/chat/b");
    tick(MOVE_STALL_MS);
    expect(stalls).toEqual([expect.objectContaining({ to: "chat/channel" })]);
  });

  it("reports five stalls in one run of the app unless told another number", () => {
    const { stalls, open, tick, frame } = app();
    for (let n = 0; n < MOVE_STALL_REPORTS_PER_RUN + 2; n += 1) {
      const release = open("chat/channel", `/chat/${n}`);
      tick(MOVE_STALL_MS);
      release();
      frame();
    }
    expect(MOVE_STALL_REPORTS_PER_RUN).toBe(5);
    expect(stalls).toHaveLength(5);
  });

  it("stops reporting after its allowance for one run of the app", () => {
    const { stalls, open, tick, frame } = app({ reportsPerRun: 2 });
    for (const channel of ["a", "b", "c"]) {
      const release = open("chat/channel", `/chat/${channel}`);
      tick(MOVE_STALL_MS);
      release();
      frame();
    }
    expect(stalls).toHaveLength(2);
  });
});

// #8162: FRAPP-MOBILE-2C (2026-12-17) needed a trace read by hand to tell a
// slow network from a stuck app. Each report now says which held the screen.
describe("what held a stalled screen (#8162)", () => {
  function app() {
    let clock = 1_000;
    const stalls: StallRecord[] = [];
    const moves: MoveRecord[] = [];
    const frames: (() => void)[] = [];
    let timers: { at: number; run: () => void }[] = [];
    const t = createMoveTimer({
      now: () => clock,
      onMove: (m) => moves.push(m),
    });
    const g = createContentGate(t, (run) => frames.push(run), {
      now: () => clock,
      later: (run, ms) => {
        const timer = { at: clock + ms, run };
        timers.push(timer);
        return () => {
          timers = timers.filter((other) => other !== timer);
        };
      },
      onStall: (stall) => stalls.push(stall),
    });
    const frame = () => {
      while (frames.length) frames.shift()!();
    };
    const tick = (ms: number) => {
      for (let step = 0; step < ms; step += 100) {
        clock += Math.min(100, ms - step);
        for (const timer of timers.filter((due) => due.at <= clock)) {
          timers = timers.filter((other) => other !== timer);
          timer.run();
        }
      }
    };
    const starve = (ms: number) => {
      clock += ms;
    };
    const open = (screen: string, address: string) => {
      t.press();
      const release = g.hold();
      g.arm(screen, address);
      frame();
      return release;
    };
    return { t, g, stalls, moves, frame, tick, starve, open };
  }

  it("says network when the check ran on time with reads still unanswered (FRAPP-MOBILE-2C)", () => {
    const { t, stalls, open, tick } = app();
    open("channel", "/x/channel/a");
    const reads = [t.apiRead(), t.apiRead(), t.apiRead(), t.apiRead()];
    reads[0]!(true);
    tick(MOVE_STALL_MS);
    expect(stalls).toEqual([
      expect.objectContaining({
        outcome: "loading",
        lateMs: 0,
        apiReads: 4,
        apiPending: 3,
        apiFailed: 0,
        cause: "network",
      }),
    ]);
  });

  it("says app when the check ran late, whatever was in flight", () => {
    const { t, stalls, open, starve, tick } = app();
    open("channel", "/x/channel/a");
    t.apiRead();
    starve(MOVE_STALL_MS + 2_000);
    tick(100);
    expect(stalls).toEqual([
      expect.objectContaining({ lateMs: 2_100, apiPending: 1, cause: "app" }),
    ]);
  });

  it("says screen when the check ran on time, every read answered, skeleton still up", () => {
    const { t, stalls, open, tick } = app();
    open("channel", "/x/channel/a");
    const done = t.apiRead();
    tick(300);
    done(true);
    done(false); // answered twice counts once
    tick(MOVE_STALL_MS);
    expect(stalls).toEqual([
      expect.objectContaining({
        apiReads: 1,
        apiPending: 0,
        apiFailed: 0,
        cause: "screen",
      }),
    ]);
  });

  it("says network while a failed read waits for its retry with nothing in flight", () => {
    const { t, stalls, open, tick } = app();
    open("channel", "/x/channel/a");
    const read = t.apiRead();
    tick(1_500);
    read(false); // a 429 or a timeout: the retry is seconds away
    tick(MOVE_STALL_MS);
    expect(stalls).toEqual([
      expect.objectContaining({
        apiPending: 0,
        apiFailed: 1,
        cause: "network",
      }),
    ]);
  });

  it("says network for a screen waiting on a read sent before its press (a prefetch it joined)", () => {
    const { t, g, stalls, open, tick, frame } = app();
    g.arm("chat", "/chat");
    frame();
    t.apiRead(); // chat home reads ahead into the channel, still out
    open("channel", "/x/channel/a"); // the channel's query joins it: no trip
    tick(MOVE_STALL_MS);
    expect(stalls).toEqual([
      expect.objectContaining({ apiReads: 0, apiPending: 1, cause: "network" }),
    ]);
  });

  // FRAPP-MOBILE-2Q: a PDF still downloading, with every API read answered,
  // was reported as "(screen)", as if the screen itself were stuck.
  it("says network for a screen waiting on a file from storage (#9236)", () => {
    const { t, stalls, open, tick } = app();
    open("resource-file/id", "/resource-file?id=a");
    t.apiRead()(true);
    const file = t.fileRead();
    tick(MOVE_STALL_MS);
    expect(stalls).toEqual([
      expect.objectContaining({
        apiReads: 1,
        apiPending: 0,
        fileReads: 1,
        filePending: 1,
        fileFailed: 0,
        cause: "network",
      }),
    ]);
    file(true);
    file(true); // answered twice counts once
    expect(t.filesInFlight()).toBe(0);
  });

  it("says network while a failed file waits for its retry", () => {
    const { t, stalls, open, tick } = app();
    open("resource-file/id", "/resource-file?id=a");
    t.fileRead()(false);
    tick(MOVE_STALL_MS);
    expect(stalls).toEqual([
      expect.objectContaining({
        filePending: 0,
        fileFailed: 1,
        cause: "network",
      }),
    ]);
  });

  it("says network for content that came late after reads, on a check that ran a moment late", () => {
    const { t, stalls, open, starve, frame } = app();
    const release = open("channel", "/x/channel/a");
    const read = t.apiRead();
    starve(MOVE_STALL_MS + 100);
    read(true);
    release();
    frame();
    expect(stalls).toEqual([
      expect.objectContaining({
        outcome: "showed",
        apiPending: 0,
        cause: "network",
      }),
    ]);
  });

  it("reads a wait left early from the move that was left", () => {
    const { t, g, stalls, open, starve, frame } = app();
    g.arm("chat", "/chat");
    frame();
    open("channel", "/x/channel/a");
    t.apiRead();
    t.apiRead()(false);
    starve(MOVE_STALL_MS + 200);
    t.press(); // Back
    g.arm("chat", "/chat");
    frame();
    expect(stalls).toEqual([
      expect.objectContaining({
        outcome: "left",
        apiReads: 2,
        apiFailed: 1,
        cause: "network",
      }),
    ]);
  });

  describe("while the app is covered", () => {
    it("pauses: covered at 3 s, nothing at 5 s; in view at 8 s, reported at 10 s", () => {
      const { g, stalls, open, tick } = app();
      open("channel", "/x/channel/a");
      tick(3_000);
      g.covered();
      tick(5_000);
      expect(stalls).toEqual([]);
      g.uncovered();
      tick(1_900);
      expect(stalls).toEqual([]);
      tick(100);
      expect(stalls).toEqual([
        expect.objectContaining({
          outcome: "loading",
          waitedMs: 10_000,
          lateMs: 0,
          cause: "screen",
        }),
      ]);
    });

    it("reports a wait already past the limit as loading once the app is in view", () => {
      const { g, stalls, open, starve, tick } = app();
      open("channel", "/x/channel/a");
      starve(MOVE_STALL_MS + 300); // the check has not run yet
      g.covered();
      tick(4_000);
      expect(stalls).toEqual([]);
      g.uncovered();
      tick(100);
      expect(stalls).toEqual([
        expect.objectContaining({
          outcome: "loading",
          lateMs: 400,
          cause: "screen",
        }),
      ]);
    });

    it("reports a wait already past the limit as left when iOS passes through inactive to the background", () => {
      const { g, stalls, open, starve, tick } = app();
      open("channel", "/x/channel/a");
      starve(MOVE_STALL_MS + 2_000);
      g.covered();
      g.away();
      tick(600_000);
      expect(stalls).toEqual([
        expect.objectContaining({
          outcome: "left",
          lateMs: 2_000,
          cause: "app",
        }),
      ]);
    });

    it("says nothing when the content arrives while covered", () => {
      const { g, stalls, moves, open, tick, frame } = app();
      const release = open("channel", "/x/channel/a");
      tick(3_000);
      g.covered();
      tick(10_000);
      release();
      frame();
      g.uncovered();
      tick(MOVE_STALL_MS * 2);
      expect(stalls).toEqual([]);
      expect(moves).toEqual([expect.objectContaining({ to: "channel" })]);
    });

    it("says nothing when the app goes from covered to the background before the limit", () => {
      const { g, stalls, open, tick } = app();
      open("channel", "/x/channel/a");
      tick(3_000);
      g.covered();
      tick(10_000);
      g.away();
      g.uncovered();
      tick(MOVE_STALL_MS * 2);
      expect(stalls).toEqual([]);
    });

    it("keeps the move's counts through a cover longer than the timer keeps a move", () => {
      const { t, g, stalls, open, tick } = app();
      open("channel", "/x/channel/a");
      t.apiRead();
      t.apiRead()(false);
      tick(3_000);
      g.covered();
      tick(70_000);
      g.uncovered();
      tick(MOVE_STALL_MS);
      expect(t.open()).toBeNull();
      expect(stalls).toEqual([
        expect.objectContaining({
          apiReads: 2,
          apiPending: 1,
          apiFailed: 1,
          cause: "network",
        }),
      ]);
    });

    it("starts the wait of a screen that came up while covered when the app is in view", () => {
      const { g, stalls, open, tick } = app();
      g.covered();
      open("channel", "/x/channel/a");
      tick(20_000);
      g.uncovered();
      tick(MOVE_STALL_MS - 100);
      expect(stalls).toEqual([]);
      tick(100);
      expect(stalls).toEqual([expect.objectContaining({ lateMs: 0 })]);
    });
  });
});

describe("stallReport", () => {
  const stall: StallRecord = {
    from: null,
    to: "chat/channel",
    waitedMs: 9_400.4,
    outcome: "showed",
    lateMs: 4_400.4,
    apiReads: 2,
    apiPending: 0,
    apiFailed: 0,
    fileReads: 3,
    filePending: 1,
    fileFailed: 0,
    cause: "app",
  };

  const tags = {
    stall: "screen",
    "stall.cause": "app",
    "stall.screen": "chat/channel",
    "stall.from": "launch",
    "stall.outcome": "showed",
    "stall.busy": "yes",
    "stall.waited_s": "9",
    "stall.late_s": "4",
    "stall.api_reads": "2",
    "stall.api_pending": "0",
    "stall.api_failed": "0",
    "stall.file_reads": "3",
    "stall.file_pending": "1",
    "stall.file_failed": "0",
  };

  it("is one issue per screen, tagged for the alert rule, with nothing about a member", () => {
    expect(stallReport(stall)).toEqual({
      message: "Screen stalled on loading: chat/channel (app)",
      fingerprint: ["screen-stall", "chat/channel"],
      tags,
    });
  });

  // Both apps send every event through this scrubber (`beforeSend`), which
  // drops `extra` and custom contexts. The first build of #8053 sent its
  // numbers as `extra`, so none of them would have reached Sentry.
  it("reaches Sentry whole through the apps' scrubber", () => {
    const { message, ...context } = stallReport(stall);
    const sent = createNoPseudonymScrubHooks().scrubError({
      message,
      level: "error",
      ...context,
    });
    expect(sent).toEqual({
      message: "Screen stalled on loading: chat/channel (app)",
      level: "error",
      fingerprint: ["screen-stall", "chat/channel"],
      tags,
    });
  });

  it("caps its numbers, so a tag keeps few values", () => {
    const long = stallReport({
      ...stall,
      waitedMs: 600_000,
      lateMs: 595_000,
      apiReads: 900,
      apiPending: 900,
    });
    expect(long.tags).toMatchObject({
      "stall.waited_s": "120",
      "stall.late_s": "120",
      "stall.api_reads": "50",
      "stall.api_pending": "50",
    });
  });

  it("names the cause in the message and a tag, keeping one issue per screen", () => {
    const report = stallReport({
      ...stall,
      lateMs: 0,
      apiPending: 4,
      cause: "network",
    });
    expect(report.message).toBe(
      "Screen stalled on loading: chat/channel (network)",
    );
    expect(report.fingerprint).toEqual(["screen-stall", "chat/channel"]);
    expect(report.tags).toMatchObject({
      "stall.cause": "network",
      "stall.api_pending": "4",
      "stall.busy": "no",
    });
  });

  it("says the thread was not busy when the check ran on time", () => {
    expect(
      stallReport({ ...stall, outcome: "loading", lateMs: 12 }).tags[
        "stall.busy"
      ],
    ).toBe("no");
  });
});
