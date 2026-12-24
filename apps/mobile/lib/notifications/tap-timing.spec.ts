/** @vitest-environment jsdom */
import { renderHook } from "@testing-library/react";
import * as Sentry from "@sentry/react-native";
import { JUMP_HELD_COPY, UNREACHABLE_COPY } from "@repo/chat-core/jump";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  endTapTiming,
  noteTapHeldBefore,
  startTapTiming,
  useTapLeft,
  useTapTiming,
} from "./tap-timing";

const T0 = Date.UTC(2026, 11, 24, 3, 0);
const spans = vi.mocked(Sentry.startInactiveSpan);
const sent = () =>
  spans.mock.calls.map(([span]) => span.attributes as Record<string, unknown>);

type Jump = Parameters<typeof useTapTiming>[1];
const waiting: Jump = { landing: null, notice: null };
const landedOn = (id: string): Jump => ({
  landing: { id, key: 1 },
  notice: null,
});
const says = (line: string, seeking = false): Jump => ({
  landing: null,
  notice: { line, seeking },
});
/** The screen the tap opened, at `m1`, with its conversation drawn. */
const conversation = (jump: Jump) =>
  renderHook(
    (props: { named: string | null; jump: Jump }) => {
      useTapLeft(props.named);
      useTapTiming(props.named, props.jump);
    },
    { initialProps: { named: "m1" as string | null, jump } },
  );

/** How long a chat opened from a notification takes to show it (#8982). */
describe("a tapped notification's timing", () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: T0 });
    spans.mockClear();
  });
  afterEach(() => {
    endTapTiming("left");
    vi.useRealTimers();
  });

  it("runs from the tap until the conversation has gone to its message, once", () => {
    const end = vi.fn();
    spans.mockReturnValueOnce({ end } as never);
    startTapTiming("m1", { launchedApp: true, inThread: false });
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
    // No id of any kind.
    expect(JSON.stringify(spans.mock.calls)).not.toContain("m1");
  });

  it("says when the message couldn't be reached, but not while it waits on the block list", () => {
    startTapTiming("m1", { launchedApp: true, inThread: false });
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

  it("ends as left when the screen closes first, its conversation drawn or not", () => {
    startTapTiming("m1", { launchedApp: true, inThread: false });
    conversation(waiting).unmount();
    startTapTiming("m2", { launchedApp: true, inThread: false });
    renderHook(() => useTapLeft("m2")).unmount();
    expect(sent().map((each) => each["notification_open.outcome"])).toEqual([
      "left",
      "left",
    ]);
  });

  it("times a second tap for the same message on, when it replaces the screen the first opened", () => {
    startTapTiming("m1", { launchedApp: true, inThread: false });
    const first = conversation(landedOn("m1"));
    startTapTiming("m1", { launchedApp: false, inThread: false });
    first.unmount();
    expect(sent()).toHaveLength(1);
    conversation(landedOn("m1"));
    expect(sent().map((each) => each["notification_open.outcome"])).toEqual([
      "shown",
      "shown",
    ]);
  });

  it("says when the message was a reply inside a thread", () => {
    startTapTiming("m1", { launchedApp: false, inThread: true });
    conversation(landedOn("m1"));
    expect(sent()).toMatchObject([{ "notification_open.in_thread": true }]);
  });

  it("times nothing for a conversation already on screen, and goes on timing the tap that opened it", () => {
    const again = { launchedApp: false, inThread: true, onScreen: true };
    startTapTiming("m1", { launchedApp: true, inThread: true });
    startTapTiming("m1", again);
    expect(sent()).toEqual([]);
    startTapTiming("m2", again);
    endTapTiming("shown");
    expect(sent().map((each) => each["notification_open.outcome"])).toEqual([
      "left",
    ]);
  });

  it("says the phone held the message already, for that tap alone", () => {
    startTapTiming("m1", { launchedApp: true, inThread: false });
    noteTapHeldBefore("m2");
    endTapTiming("shown", "m1");
    startTapTiming("m1", { launchedApp: true, inThread: false });
    noteTapHeldBefore("m1");
    endTapTiming("shown", "m1");
    expect(sent().map((each) => each["notification_open.held_before"])).toEqual(
      [false, true],
    );
  });

  it("leaves a newer tap's timing alone when the conversation it replaced closes", () => {
    startTapTiming("m1", { launchedApp: true, inThread: false });
    const first = conversation(waiting);
    startTapTiming("m2", { launchedApp: true, inThread: false });
    first.unmount();
    expect(sent()).toHaveLength(1);
    endTapTiming("shown", "m2");
    expect(sent().map((each) => each["notification_open.outcome"])).toEqual([
      "left",
      "shown",
    ]);
  });

  it("keeps the first start when the same tap is handed over twice", () => {
    startTapTiming("m1", { launchedApp: true, inThread: false });
    vi.advanceTimersByTime(300);
    startTapTiming("m1", { launchedApp: false, inThread: false });
    endTapTiming("shown", "m1");
    expect(sent()).toHaveLength(1);
    expect(sent()[0]).toMatchObject({
      "notification_open.wait_ms": 300,
      "notification_open.launched_app": true,
    });
  });

  it("records nothing for a jump no notification asked for", () => {
    conversation(landedOn("m1")).unmount();
    expect(sent()).toEqual([]);
  });
});
