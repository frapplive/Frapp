import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { Text, View } from "react-native";
import { usePathname, useGlobalSearchParams, useSegments } from "expo-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { forgetMovesSent, movesSent } from "../ui/content-ready";
import { Skeleton } from "../ui/states";
import { MoveTiming } from "./move-timer";

vi.mock("@expo/vector-icons", () => ({ Feather: "Feather" }));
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
});
