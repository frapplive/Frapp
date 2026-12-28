import { useEffect } from "react";
import * as Sentry from "@sentry/react-native";
import { onlineManager } from "@tanstack/react-query";
import { setRecorder } from "@repo/observability/identified-posthog";
import {
  act,
  create,
  type ReactTestInstance,
  type ReactTestRenderer,
} from "react-test-renderer";
import { AppState, Text, View } from "react-native";
import { usePathname, useGlobalSearchParams, useSegments } from "expo-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { contentAway, forgetMovesSent, movesSent } from "../ui/content-ready";
import { Skeleton } from "@repo/ui/phone/skeleton";
import { Layer } from "@repo/ui/phone/layer";
import { FrappUi } from "../ui/provider";
import { MoveTiming } from "./move-timer";
import { swipeBackListeners } from "./stack";

vi.mock("@repo/hooks", () => ({ useChapterAccent: () => null }));

// The API client's read hook, as the shell sets it: a test plays a read
// going out (and its answer) through what the shell gave it (#8162).
let readGoesOut: (() => ((ok: boolean) => void) | void) | null = null;
vi.mock("@repo/api-sdk", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/api-sdk")>()),
  setApiReadListener: (listener: () => ((ok: boolean) => void) | void) => {
    readGoesOut = listener;
    return () => {
      if (readGoesOut === listener) readGoesOut = null;
    };
  },
}));

let tree: ReactTestRenderer | undefined;
beforeEach(() => {
  vi.useFakeTimers();
  forgetMovesSent();
});
afterEach(async () => {
  await act(async () => tree?.unmount());
  tree = undefined;
  // The gate is one per run of the app: let its last frame run and end the
  // open move, so a test never starts inside the wait the one before left.
  await act(async () => {
    vi.advanceTimersByTime(1);
  });
  contentAway();
  onlineManager.setOnline(true);
  vi.useRealTimers();
});

/** A finger lands on what carries `testID`; what the views above it answered. */
function touch(testID: string) {
  let node: ReactTestInstance | null = tree!.root.findAll(
    (found) => found.props.testID === testID,
  )[0]!;
  const heard: unknown[] = [];
  for (; node; node = node.parent) {
    // Each view once: its component and what that draws share their props.
    if (typeof node.type !== "string") continue;
    const hear = node.props.onStartShouldSetResponderCapture as
      (() => unknown) | undefined;
    if (hear) heard.push(hear());
  }
  return heard;
}

/** Where the app is, as its router says it. */
function at(screen: "chat" | "channel", channel = "5f0c") {
  const chat = screen === "chat";
  vi.mocked(useSegments).mockReturnValue(
    (chat ? ["(app)", "(tabs)"] : ["(app)", "channel"]) as never,
  );
  vi.mocked(usePathname).mockReturnValue(`/${screen}`);
  vi.mocked(useGlobalSearchParams).mockReturnValue(chat ? {} : { channel });
}

function Screen({ loading }: { loading: boolean }) {
  return loading ? (
    <Skeleton label="Loading the channel">
      <View />
    </Skeleton>
  ) : (
    <Text>Rows</Text>
  );
}

async function draw(loading: boolean, menu = false) {
  await act(async () => {
    const element = (
      <FrappUi>
        <MoveTiming>
          <View testID="screen">
            <Screen loading={loading} />
          </View>
          {menu ? (
            <Layer onBack={() => undefined} onOutside={() => undefined}>
              <View testID="choice" />
            </Layer>
          ) : null}
        </MoveTiming>
      </FrappUi>
    );
    if (tree) tree.update(element);
    else tree = create(element);
  });
  await act(async () => {
    vi.advanceTimersByTime(1);
  });
}

/** From Chat home, a touch that opens a channel still on its skeleton. */
async function openChannelLoading(channel: string) {
  at("chat");
  await draw(false);
  touch("screen");
  at("channel", channel);
  await draw(true);
}

function appStateChanges(to: string) {
  vi.mocked(AppState.addEventListener).mock.calls.findLast(
    ([event]) => event === "change",
  )![1](to as never);
}

describe("click to content on the phone (#7604)", () => {
  it("times a touch to the next route's content, waiting out its skeleton", async () => {
    at("chat");
    await draw(false);
    // The touch is watched, never taken.
    expect(touch("screen")).toEqual([false]);
    at("channel");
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

  it("times a menu's choice from the choice, not from the tap that opened the menu", async () => {
    at("chat");
    await draw(false);
    touch("screen");
    await draw(false, true);
    await act(async () => {
      vi.advanceTimersByTime(4_000); // reading it
    });
    expect(touch("choice")).toEqual([false]);
    at("channel");
    await draw(false);
    expect(movesSent()).toHaveLength(1);
    expect(movesSent()[0]!.responseMs).toBeLessThan(100);
  });

  /** What the stack says of the open screen, or of one the route has left. */
  const stack = (isOpen = true) =>
    swipeBackListeners({ navigation: { isFocused: () => isOpen } });
  /** Out of a channel, 3 s after `gesture` began, and the move that made. */
  async function backToChatAfter(gesture: () => void) {
    at("channel");
    await draw(false);
    touch("screen");
    gesture();
    await act(async () => {
      vi.advanceTimersByTime(3_000);
    });
    at("chat");
    await draw(false);
    expect(movesSent()).toHaveLength(1);
    return movesSent()[0]!;
  }

  it("doesn't count a swipe back as a wait", async () => {
    const move = await backToChatAfter(() =>
      stack().transitionStart({ data: { closing: true } }),
    );
    expect(move).toMatchObject({ responseMs: 0, swiped: true });
    expect(move.contentMs).toBeLessThan(100);
  });

  it("still counts the wait after a swipe that was let go, and after a press", async () => {
    const letGo = await backToChatAfter(() => {
      stack().transitionStart({ data: { closing: true } });
      stack().gestureCancel();
    });
    expect(letGo.swiped).toBe(false);
    expect(letGo.responseMs).toBeGreaterThanOrEqual(3_000);
    forgetMovesSent();
    // A press has changed the route by the time its screen slides away.
    const pressed = await backToChatAfter(() =>
      stack(false).transitionStart({ data: { closing: true } }),
    );
    expect(pressed.swiped).toBe(false);
  });

  it("tells the recorder of a screen before the screen records anything", async () => {
    const heard: string[] = [];
    setRecorder({
      screenOpened: (name: string) => heard.push(name),
      screenShown: () => heard.push("content"),
    } as never);
    vi.mocked(useSegments).mockReturnValue(["(app)", "rush"] as never);
    vi.mocked(usePathname).mockReturnValue("/rush");
    vi.mocked(useGlobalSearchParams).mockReturnValue({});
    function FailsAtOnce() {
      useEffect(() => void heard.push("an error card"), []);
      return null;
    }
    await act(async () => {
      tree = create(
        <MoveTiming>
          <FailsAtOnce />
        </MoveTiming>,
      );
    });
    setRecorder(null);
    expect(heard).toEqual(["rush", "an error card"]);
  });

  it("opens a screen once, though its route takes off what it was opened with", async () => {
    const heard: string[] = [];
    setRecorder({
      screenOpened: (name: string) => heard.push(name),
      screenShown: () => undefined,
    } as never);
    vi.mocked(useSegments).mockReturnValue(["(app)", "channel"] as never);
    vi.mocked(usePathname).mockReturnValue("/channel");
    const at = async (params: Record<string, string | undefined>) => {
      vi.mocked(useGlobalSearchParams).mockReturnValue(params as never);
      await draw(false);
    };
    await at({ channel: "a1", message: "9", still: "1" });
    await at({ channel: "a1", message: "9", still: undefined });
    await at({ channel: "a1" });
    expect(heard).toEqual(["channel/message"]);
    // Another message in it, from a notification, is somewhere they went.
    await at({ channel: "a1", message: "10" });
    await at({ channel: "a1" });
    await at({ channel: "b2" });
    setRecorder(null);
    expect(heard).toEqual(["channel/message", "channel/message", "channel"]);
  });

  // #8053: on 2026-12-15 channels sat on their skeleton for 5 to 45 s and
  // nothing was sent, because a move over the abandon limit was dropped.
  it("tells Sentry once about a route still on its skeleton 5 s after the touch", async () => {
    vi.mocked(Sentry.captureMessage).mockClear();
    await openChannelLoading("9a1d");
    await act(async () => {
      vi.advanceTimersByTime(4_900);
    });
    expect(Sentry.captureMessage).not.toHaveBeenCalled();
    await act(async () => {
      vi.advanceTimersByTime(200);
    });
    expect(Sentry.captureMessage).toHaveBeenCalledTimes(1);
    expect(Sentry.captureMessage).toHaveBeenCalledWith(
      "Screen stalled on loading: channel (screen)",
      expect.objectContaining({
        level: "error",
        fingerprint: ["screen-stall", "channel"],
        tags: expect.objectContaining({
          stall: "screen",
          "stall.screen": "channel",
          "stall.outcome": "loading",
          "stall.busy": "no",
          "stall.cause": "screen",
        }),
      }),
    );
    // Nothing in it could name the channel.
    expect(
      JSON.stringify(vi.mocked(Sentry.captureMessage).mock.calls),
    ).not.toContain("9a1d");
    // The content arriving late is still sent, as a slow move.
    await act(async () => {
      vi.advanceTimersByTime(8_000);
    });
    await draw(false);
    expect(Sentry.captureMessage).toHaveBeenCalledTimes(1);
    expect(movesSent().at(-1)).toMatchObject({ to: "channel" });
    expect(movesSent().at(-1)!.contentMs).toBeGreaterThanOrEqual(13_000);
  });

  // #8162: the shell hands each read's answer back, so a channel waiting on
  // a read says network and one whose reads all came back says screen.
  it("says network while the channel's read is out, and screen once it came back", async () => {
    vi.mocked(Sentry.captureMessage).mockClear();
    await openChannelLoading("3e3e");
    const answered = readGoesOut!();
    expect(answered).toBeTypeOf("function");
    await act(async () => {
      vi.advanceTimersByTime(5_100);
    });
    expect(Sentry.captureMessage).toHaveBeenCalledWith(
      "Screen stalled on loading: channel (network)",
      expect.objectContaining({
        tags: expect.objectContaining({
          "stall.cause": "network",
          "stall.api_pending": "1",
        }),
      }),
    );
    answered!(true);
    await act(async () => {
      vi.advanceTimersByTime(1);
    });
    contentAway();
    vi.mocked(Sentry.captureMessage).mockClear();
    await openChannelLoading("4f4f");
    readGoesOut!()!(true);
    await act(async () => {
      vi.advanceTimersByTime(5_100);
    });
    expect(Sentry.captureMessage).toHaveBeenCalledWith(
      "Screen stalled on loading: channel (screen)",
      expect.objectContaining({
        tags: expect.objectContaining({
          "stall.cause": "screen",
          "stall.api_pending": "0",
        }),
      }),
    );
  });

  it("says nothing about a skeleton left up while the app is in the background", async () => {
    vi.mocked(Sentry.captureMessage).mockClear();
    await openChannelLoading("9a1d");
    await act(async () => {
      vi.advanceTimersByTime(2_000);
    });
    appStateChanges("inactive"); // the app switcher: still on screen
    appStateChanges("background");
    await act(async () => {
      vi.advanceTimersByTime(600_000);
    });
    const sent = movesSent().length;
    await draw(false);
    expect(Sentry.captureMessage).not.toHaveBeenCalled();
    expect(movesSent()).toHaveLength(sent);
  });

  // #8162: FRAPP-MOBILE-2C was sent while Control Center covered the app
  // from 3 s into the wait. Covered pauses the watch; active resumes it.
  it("pauses the watch while the phone is covered, and resumes it when it is active", async () => {
    vi.mocked(Sentry.captureMessage).mockClear();
    await openChannelLoading("77aa");
    await act(async () => {
      vi.advanceTimersByTime(3_000);
    });
    appStateChanges("inactive"); // Control Center, the shade, the app switcher
    await act(async () => {
      vi.advanceTimersByTime(5_000);
    });
    expect(Sentry.captureMessage).not.toHaveBeenCalled();
    appStateChanges("active");
    await act(async () => {
      vi.advanceTimersByTime(1_900);
    });
    expect(Sentry.captureMessage).not.toHaveBeenCalled();
    await act(async () => {
      vi.advanceTimersByTime(200);
    });
    expect(Sentry.captureMessage).toHaveBeenCalledTimes(1);
    expect(Sentry.captureMessage).toHaveBeenCalledWith(
      "Screen stalled on loading: channel (screen)",
      expect.objectContaining({
        fingerprint: ["screen-stall", "channel"],
        tags: expect.objectContaining({
          "stall.cause": "screen",
          "stall.api_pending": "0",
          "stall.outcome": "loading",
        }),
      }),
    );
  });

  it("says nothing while the phone is offline, and reports the next stall once it is back", async () => {
    vi.mocked(Sentry.captureMessage).mockClear();
    onlineManager.setOnline(false);
    await openChannelLoading("b1b1");
    await act(async () => {
      vi.advanceTimersByTime(6_000);
    });
    expect(Sentry.captureMessage).not.toHaveBeenCalled();
    onlineManager.setOnline(true);
    await openChannelLoading("c2c2");
    await act(async () => {
      vi.advanceTimersByTime(5_100);
    });
    expect(Sentry.captureMessage).toHaveBeenCalledTimes(1);
  });
});
