import { describe, expect, it } from "vitest";
import {
  MOVE_ABANDON_MS,
  MOVE_SLOW_LIMIT_MS,
  MOVE_STALL_MS,
  createContentGate,
  createMoveTimer,
  isMoveScreenName,
  moveSpanAttributes,
  stallReport,
  type MoveRecord,
  type StallRecord,
} from "./move-timer";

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
    t.content("settings/[page]", { seenBefore: false, address: "/settings/[page]" });
    expect(moves).toEqual([
      {
        from: "chat",
        to: "settings/[page]",
        responseMs: 16,
        contentMs: 100,
        seenBefore: false,
        pageRequests: 1,
        apiReads: 2,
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
    expect(moves[0]).toMatchObject({ responseMs: 40, contentMs: 2_000, apiReads: 1 });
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
    expect(moves[0]).toMatchObject({ to: "chat", responseMs: 50, contentMs: 100 });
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
      }),
    ).toEqual({
      "move.from": "launch",
      "move.to": "chat",
      "move.response_ms": 40,
      "move.content_ms": 120,
      "move.seen_before": true,
      "move.page_requests": 0,
      "move.api_reads": 1,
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
  function app(options: { reportsPerRun?: number } = {}) {
    let clock = 1_000;
    const moves: MoveRecord[] = [];
    const stalls: StallRecord[] = [];
    const frames: (() => void)[] = [];
    let timers: { at: number; run: () => void }[] = [];
    const t = createMoveTimer({ now: () => clock, onMove: (m) => moves.push(m) });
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
      expect.objectContaining({ outcome: "loading", waitedMs: 45_000, lateMs: 40_000 }),
    ]);
  });

  it("reports backing out of a screen that stalled, and times the way back from the Back press", () => {
    const { t, g, stalls, moves, open, starve, frame } = app();
    g.arm("chat", "/chat");
    frame();
    const release = open("chat/channel", "/chat/a");
    starve(7_000);
    t.press(); // Back
    starve(100);
    release(); // the channel's skeleton leaves with its screen
    g.arm("chat", "/chat");
    frame();
    expect(stalls).toEqual([
      expect.objectContaining({ from: "chat", to: "chat/channel", outcome: "left", waitedMs: 7_100 }),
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

  it("follows a redirect on the first press's clock", () => {
    const { g, stalls, open, tick } = app();
    open("join", "/join");
    tick(1_000);
    g.arm("join/code", "/join/code"); // no press: the page moved itself on
    tick(MOVE_STALL_MS - 1_000);
    expect(stalls).toEqual([
      expect.objectContaining({ to: "join/code", outcome: "loading", waitedMs: MOVE_STALL_MS }),
    ]);
  });

  it("does not watch a screen that arms long after the press it would be timed from", () => {
    const { t, g, stalls, tick, frame } = app();
    g.arm("chat", "/chat");
    frame();
    t.press();
    t.responded(); // a skeleton in place, no new screen: the move stays open
    tick(MOVE_STALL_MS + 1_000);
    g.hold();
    g.arm("events", "/events"); // opened by nothing pressed (a link from outside)
    tick(MOVE_STALL_MS * 3);
    expect(stalls).toEqual([]);
  });

  it("reports a stalled wait when the app goes away, then forgets it", () => {
    const { t, g, stalls, moves, open, starve, tick, frame } = app();
    const release = open("chat/channel", "/chat/a");
    starve(6_000);
    g.away();
    expect(stalls).toEqual([expect.objectContaining({ outcome: "left", waitedMs: 6_000 })]);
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

describe("stallReport", () => {
  const stall: StallRecord = {
    from: null,
    to: "chat/channel",
    waitedMs: 9_400.4,
    outcome: "showed",
    lateMs: 4_400.4,
    apiReads: 2,
  };

  it("is one issue per screen, tagged for the alert rule, with nothing about a member", () => {
    expect(stallReport(stall)).toEqual({
      message: "Screen stalled on loading: chat/channel",
      fingerprint: ["screen-stall", "chat/channel"],
      tags: {
        stall: "screen",
        "stall.screen": "chat/channel",
        "stall.outcome": "showed",
        "stall.busy": "yes",
      },
      extra: { from: "launch", waited_ms: 9_400, late_ms: 4_400, api_reads: 2 },
    });
  });

  it("says the thread was not busy when the check ran on time", () => {
    expect(stallReport({ ...stall, outcome: "loading", lateMs: 12 }).tags["stall.busy"]).toBe("no");
  });
});
