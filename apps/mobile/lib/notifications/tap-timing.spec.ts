/** @vitest-environment jsdom */
import { renderHook } from "@testing-library/react";
import * as Sentry from "@sentry/react-native";
import { JUMP_HELD_COPY, UNREACHABLE_COPY } from "@repo/chat-core/jump";
import {
  setRecorder,
  type PressedNotification,
} from "@repo/observability/identified-posthog";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { recordRows } from "@repo/observability/testing/recorded-rows";
import {
  noteTapHeldBefore,
  startTapTiming,
  useTapLeft,
  useTapTiming,
} from "./tap-timing";

const T0 = Date.UTC(2026, 11, 24, 3, 0);
const spans = vi.mocked(Sentry.startInactiveSpan);
const sent = () =>
  spans.mock.calls.map(([span]) => span.attributes as Record<string, unknown>);

/** A tap on the push about a message, `m1` by default, that opens its chat. */
const tapped = (
  {
    messageId = "m1",
    inThread = false,
  }: { messageId?: string; inThread?: boolean } = {},
  pressed: Partial<PressedNotification> = {},
) => {
  const { id = `push of ${messageId}` } = pressed;
  const press = startTapTiming(
    id,
    () => ({
      category: "chat",
      was: "closed",
      promises: ["channel"],
      ...pressed,
      id,
    }),
    { messageId, inThread },
  );
  press?.went();
  return press;
};

type Jump = Parameters<typeof useTapTiming>[1];
const waiting: Jump = { landing: null, notice: null, sought: "m1" };
const landedOn = (id: string): Jump => ({
  landing: { id, key: 1 },
  notice: null,
  sought: id,
});
const says = (line: string, seeking = false): Jump => ({
  landing: null,
  notice: { line, seeking },
  sought: "m1",
});
/** As a send leaves it: nothing is looked for. */
const calledOff: Jump = { landing: null, notice: null, sought: null };
const none: ReadonlySet<string> = new Set();
type Screen = {
  named: string | null;
  jump: Jump;
  drawn?: ReadonlySet<string>;
};
/** The screen the tap opened, at `m1`, with its conversation drawn. */
const conversation = (jump: Jump) =>
  renderHook(
    (props: Screen) => {
      useTapLeft(props.named);
      useTapTiming(props.named, props.jump, props.drawn ?? none);
    },
    { initialProps: { named: "m1", jump } as Screen },
  );

/** How long a chat opened from a notification takes to show it (#8982). */
describe("a tapped notification's timing", () => {
  let recorded: ReturnType<typeof recordRows>;
  beforeEach(() => {
    vi.useFakeTimers({ now: T0 });
    recorded = recordRows();
    spans.mockClear();
  });
  afterEach(() => {
    recorded.recorder.away();
    setRecorder(null);
    vi.useRealTimers();
  });

  it("runs from the tap until the conversation has gone to its message, once", async () => {
    const end = vi.fn();
    spans.mockReturnValueOnce({ end } as never);
    tapped();
    const { rerender } = conversation(waiting);
    expect(sent()).toEqual([]);

    vi.advanceTimersByTime(1450);
    rerender({ named: "m1", jump: landedOn("m1") });
    rerender({ named: null, jump: waiting });

    expect(sent()).toEqual([
      {
        "notification_open.outcome": "shown",
        "notification_open.wait_ms": 1450,
        "notification_open.held_before": false,
        "notification_open.launched_app": true,
        "notification_open.in_thread": false,
      },
    ]);
    expect(spans.mock.calls[0]?.[0]).toMatchObject({
      op: "ui.notification_open",
      startTime: T0 / 1000,
    });
    expect(end).toHaveBeenCalledWith((T0 + 1450) / 1000);
    // The row is of the same start and end, and neither has an id in it.
    const rows = await recorded.rows();
    expect(rows).toEqual([
      expect.objectContaining({
        name: "notification-opened",
        outcome: "ok",
        ms: 1450,
      }),
    ]);
    expect(JSON.stringify([spans.mock.calls, rows])).not.toContain("m1");
  });

  it("says when the message couldn't be reached, but not while it waits on the block list", () => {
    tapped();
    const { rerender } = conversation(waiting);
    rerender({ named: "m1", jump: says("Finding", true) });
    // The route has dropped the message by now.
    rerender({ named: null, jump: says(JUMP_HELD_COPY) });
    expect(sent()).toEqual([]);
    rerender({ named: null, jump: says(UNREACHABLE_COPY.missing) });
    expect(sent().map((each) => each["notification_open.outcome"])).toEqual([
      "unreachable",
    ]);
  });

  it("still ends as its message is drawn, when a send called off the jump to it", () => {
    tapped();
    const { rerender } = conversation(waiting);
    vi.advanceTimersByTime(800);
    rerender({ named: null, jump: calledOff });
    // Another jump lands meanwhile, or fails: that is not this tap's end.
    rerender({ named: null, jump: landedOn("m5") });
    rerender({
      named: null,
      jump: { ...says(UNREACHABLE_COPY.missing), sought: "m6" },
    });
    expect(sent()).toEqual([]);
    vi.advanceTimersByTime(1200);
    rerender({ named: null, jump: calledOff, drawn: new Set(["m1"]) });
    expect(sent()).toMatchObject([
      {
        "notification_open.outcome": "shown",
        "notification_open.wait_ms": 2000,
      },
    ]);
  });

  it("ends as left ten seconds after its jump was called off, when its message never comes", () => {
    tapped();
    recorded.recorder.screenOpened("channel/message", 0);
    recorded.recorder.screenShown();
    const { rerender } = conversation(waiting);
    // Looked for, it is waited for as long as that takes.
    vi.advanceTimersByTime(12_000);
    expect(sent()).toEqual([]);
    rerender({ named: null, jump: calledOff });
    vi.advanceTimersByTime(60_000);
    expect(sent()).toMatchObject([
      {
        "notification_open.outcome": "left",
        "notification_open.wait_ms": 22_000,
      },
    ]);
  });

  it("ends as left when the screen closes first, its conversation drawn or not", () => {
    tapped();
    conversation(waiting).unmount();
    tapped({ messageId: "m2" });
    renderHook(() => useTapLeft("m2")).unmount();
    expect(sent().map((each) => each["notification_open.outcome"])).toEqual([
      "left",
      "left",
    ]);
  });

  it("times a second tap for the same message on, when it replaces the screen the first opened", () => {
    tapped();
    const first = conversation(landedOn("m1"));
    tapped({}, { id: "another push", was: "open" });
    first.unmount();
    expect(sent()).toHaveLength(1);
    conversation(landedOn("m1"));
    expect(sent().map((each) => each["notification_open.outcome"])).toEqual([
      "shown",
      "shown",
    ]);
  });

  it("says when the message was a reply inside a thread", () => {
    tapped({ inThread: true });
    conversation(landedOn("m1"));
    expect(sent()).toMatchObject([{ "notification_open.in_thread": true }]);
  });

  it("says the phone held the message already, for that tap alone", () => {
    tapped();
    noteTapHeldBefore("m2");
    conversation(landedOn("m1"));
    tapped();
    noteTapHeldBefore("m1");
    conversation(landedOn("m1"));
    expect(sent().map((each) => each["notification_open.held_before"])).toEqual(
      [false, true],
    );
  });

  it("leaves a newer tap's timing alone when the conversation it replaced closes", () => {
    tapped();
    const first = conversation(waiting);
    tapped({ messageId: "m2" });
    first.unmount();
    expect(sent()).toHaveLength(1);
    renderHook(() => useTapTiming("m2", landedOn("m2"), none));
    expect(sent().map((each) => each["notification_open.outcome"])).toEqual([
      "left",
      "shown",
    ]);
  });

  it("keeps the first start when the same tap is handed over twice", () => {
    tapped();
    vi.advanceTimersByTime(300);
    tapped({}, { was: "open" });
    noteTapHeldBefore("m1");
    conversation(landedOn("m1"));
    expect(sent()).toEqual([
      expect.objectContaining({
        "notification_open.wait_ms": 300,
        "notification_open.held_before": true,
        "notification_open.launched_app": true,
      }),
    ]);
  });

  it("ends as left when the app is put away", () => {
    tapped();
    vi.advanceTimersByTime(300);
    recorded.recorder.away();
    conversation(landedOn("m1"));
    expect(sent().map((each) => each["notification_open.outcome"])).toEqual([
      "left",
    ]);
  });

  it("keeps the span's three words when another screen opened than the chat", () => {
    tapped();
    recorded.recorder.screenOpened("home", 0);
    recorded.recorder.screenShown();
    vi.advanceTimersByTime(2_000);
    expect(sent().map((each) => each["notification_open.outcome"])).toEqual([
      "unreachable",
    ]);
  });

  it("records nothing, and opens the chat as ever, where no recorder runs", () => {
    setRecorder(null);
    expect(tapped()).toBeUndefined();
    noteTapHeldBefore("m1");
    conversation(landedOn("m1")).unmount();
    expect(sent()).toEqual([]);
  });

  it("records nothing for a jump no notification asked for", () => {
    conversation(landedOn("m1")).unmount();
    expect(sent()).toEqual([]);
  });
});
