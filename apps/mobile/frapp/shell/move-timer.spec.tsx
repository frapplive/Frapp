import * as Sentry from "@sentry/react-native";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { AppState, Text, View } from "react-native";
import { usePathname, useGlobalSearchParams, useSegments } from "expo-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { forgetMovesSent, movesSent } from "../ui/content-ready";
import { Skeleton } from "../ui/states";
import { MoveTiming } from "./move-timer";

vi.mock("@repo/hooks", () => ({ useChapterAccent: () => null }));

let tree: ReactTestRenderer | undefined;
beforeEach(() => {
  vi.useFakeTimers();
  forgetMovesSent();
});
afterEach(async () => {
  await act(async () => tree?.unmount());
  tree = undefined;
  vi.useRealTimers();
});

function Screen({ loading }: { loading: boolean }) {
  return loading ? (
    <Skeleton label="Loading the channel">
      <View />
    </Skeleton>
  ) : (
    <Text>Rows</Text>
  );
}

async function draw(loading: boolean) {
  await act(async () => {
    const element = (
      <MoveTiming>
        <Screen loading={loading} />
      </MoveTiming>
    );
    if (tree) tree.update(element);
    else tree = create(element);
  });
  await act(async () => {
      vi.advanceTimersByTime(1);
    });
}

describe("click to content on the phone (#7604)", () => {
  it("times a touch to the next route's content, waiting out its skeleton", async () => {
    vi.mocked(useSegments).mockReturnValue(["(app)", "(frapp)", "x", "(tabs)"] as never);
    vi.mocked(usePathname).mockReturnValue("/x");
    vi.mocked(useGlobalSearchParams).mockReturnValue({});
    await draw(false);
    const root = tree!.root.findAll(
      (node) => typeof node.props.onStartShouldSetResponderCapture === "function",
    )[0]!;
    // The touch is watched, never taken.
    expect(root.props.onStartShouldSetResponderCapture()).toBe(false);
    vi.mocked(useSegments).mockReturnValue(["(app)", "(frapp)", "x", "channel"] as never);
    vi.mocked(usePathname).mockReturnValue("/x/channel");
    vi.mocked(useGlobalSearchParams).mockReturnValue({ channel: "5f0c" });
    await draw(true);
    expect(movesSent()).toEqual([]);
    await act(async () => {
      vi.advanceTimersByTime(30);
    });
    await draw(false);
    expect(movesSent()).toHaveLength(1);
    expect(movesSent()[0]).toMatchObject({
      from: "home",
      to: "channel",
      seenBefore: false,
      pageRequests: 0,
    });
    expect(movesSent()[0]!.contentMs).toBeGreaterThanOrEqual(30);
  });

  // #8053: on 2026-12-15 channels sat on their skeleton for 5 to 45 s and
  // nothing was sent, because a move over the abandon limit was dropped.
  it("tells Sentry once about a route still on its skeleton 5 s after the touch", async () => {
    vi.mocked(Sentry.captureMessage).mockClear();
    vi.mocked(useSegments).mockReturnValue(["(app)", "(frapp)", "x", "(tabs)"] as never);
    vi.mocked(usePathname).mockReturnValue("/x");
    vi.mocked(useGlobalSearchParams).mockReturnValue({});
    await draw(false);
    const root = tree!.root.findAll(
      (node) => typeof node.props.onStartShouldSetResponderCapture === "function",
    )[0]!;
    root.props.onStartShouldSetResponderCapture();
    vi.mocked(useSegments).mockReturnValue(["(app)", "(frapp)", "x", "channel"] as never);
    vi.mocked(usePathname).mockReturnValue("/x/channel");
    vi.mocked(useGlobalSearchParams).mockReturnValue({ channel: "9a1d" });
    await draw(true);
    await act(async () => {
      vi.advanceTimersByTime(4_900);
    });
    expect(Sentry.captureMessage).not.toHaveBeenCalled();
    await act(async () => {
      vi.advanceTimersByTime(200);
    });
    expect(Sentry.captureMessage).toHaveBeenCalledTimes(1);
    expect(Sentry.captureMessage).toHaveBeenCalledWith(
      "Screen stalled on loading: channel",
      expect.objectContaining({
        level: "error",
        fingerprint: ["screen-stall", "channel"],
        tags: expect.objectContaining({
          stall: "screen",
          "stall.screen": "channel",
          "stall.outcome": "loading",
          "stall.busy": "no",
        }),
      }),
    );
    // Nothing in it could name the channel.
    expect(JSON.stringify(vi.mocked(Sentry.captureMessage).mock.calls)).not.toContain("9a1d");
    // The content arriving late is still sent, as a slow move.
    await act(async () => {
      vi.advanceTimersByTime(8_000);
    });
    await draw(false);
    expect(Sentry.captureMessage).toHaveBeenCalledTimes(1);
    expect(movesSent().at(-1)).toMatchObject({ to: "channel" });
    expect(movesSent().at(-1)!.contentMs).toBeGreaterThanOrEqual(13_000);
  });

  it("says nothing about a skeleton left up while the app is in the background", async () => {
    vi.mocked(Sentry.captureMessage).mockClear();
    vi.mocked(useSegments).mockReturnValue(["(app)", "(frapp)", "x", "(tabs)"] as never);
    vi.mocked(usePathname).mockReturnValue("/x");
    vi.mocked(useGlobalSearchParams).mockReturnValue({});
    await draw(false);
    const root = tree!.root.findAll(
      (node) => typeof node.props.onStartShouldSetResponderCapture === "function",
    )[0]!;
    root.props.onStartShouldSetResponderCapture();
    vi.mocked(useSegments).mockReturnValue(["(app)", "(frapp)", "x", "channel"] as never);
    vi.mocked(usePathname).mockReturnValue("/x/channel");
    vi.mocked(useGlobalSearchParams).mockReturnValue({ channel: "9a1d" });
    await draw(true);
    await act(async () => {
      vi.advanceTimersByTime(2_000);
    });
    const onAppState = vi
      .mocked(AppState.addEventListener)
      .mock.calls.findLast(([event]) => event === "change")![1];
    onAppState("inactive"); // the app switcher: still on screen
    onAppState("background");
    await act(async () => {
      vi.advanceTimersByTime(600_000);
    });
    const sent = movesSent().length;
    await draw(false);
    expect(Sentry.captureMessage).not.toHaveBeenCalled();
    expect(movesSent()).toHaveLength(sent);
  });
});
