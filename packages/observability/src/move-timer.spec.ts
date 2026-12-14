import { describe, expect, it } from "vitest";
import {
  MOVE_ABANDON_MS,
  createContentGate,
  createMoveTimer,
  isMoveScreenName,
  moveSpanAttributes,
  type MoveRecord,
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
