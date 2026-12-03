/** @vitest-environment jsdom */
import React from "react";
import { act } from "react";
import { create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useGlobalSearchParams, usePathname, useRouter } from "expo-router";
import type { RecorderState } from "@/lib/minutes/recorder/machine";

const session = vi.hoisted(() => ({
  state: { phase: "idle", refusal: null } as unknown,
}));
vi.mock("@/lib/minutes/recorder/session", () => ({
  useMeetingRecorder: () => ({ state: session.state, recorder: null }),
}));
const connection = vi.hoisted(() => ({ state: "ONLINE" }));
vi.mock("@/lib/connection/use-connection", () => ({
  useConnection: () => ({ state: connection.state }),
}));

import { StatusPills } from "@/frapp/shell/status-pills";
import { screenText } from "@/test/screen-text";

const RECORDING: RecorderState = {
  phase: "recording",
  subject: { meetingId: "m1", eventName: "Chapter meeting", maxSeconds: 7200 },
  seconds: 3723,
  paused: null,
};

/**
 * The new tree's two pills over every new screen (#6447): the connection
 * and the recording, by the rules today's pills read (`connectionIndicator`,
 * `recordingBarView`), which hold their words in their own specs.
 */
describe("the new Frapp's status pills", () => {
  const router = vi.mocked(useRouter)();
  let tree: ReactTestRenderer | undefined;
  beforeEach(() => {
    vi.clearAllMocks();
    session.state = { phase: "idle", refusal: null };
    connection.state = "ONLINE";
    vi.mocked(usePathname).mockReturnValue("/x/chat");
    vi.mocked(useGlobalSearchParams).mockReturnValue({});
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
    vi.mocked(usePathname).mockReturnValue("/");
  });

  const draw = () => {
    act(() => {
      tree = create(<StatusPills />);
    });
    return tree!;
  };
  const pills = () =>
    tree!.root.findAll((node) => (node.type as unknown) === "Pressable");

  it("draws nothing while the connection is fine and nothing records", () => {
    expect(draw().toJSON()).toBeNull();
  });

  it("says the connection's state short, and the whole sentence on a press", () => {
    connection.state = "OFFLINE";
    draw();
    const [pill] = pills();
    expect(screenText(tree!)).toBe("Offline");
    // A screen reader hears the whole sentence, and when it changes.
    expect(pill!.props.accessibilityLabel).toBe(
      "You're offline. Showing cached data.",
    );
    expect(pill!.props.accessibilityLiveRegion).toBe("polite");
    expect(pill!.props.accessibilityState).toEqual({ expanded: false });

    act(() => pills()[0]!.props.onPress());
    expect(screenText(tree!)).toBe("You're offline. Showing cached data.");
    expect(pills()[0]!.props.accessibilityState).toEqual({ expanded: true });
    act(() => pills()[0]!.props.onPress());
    expect(screenText(tree!)).toBe("Offline");
  });

  it("says a meeting is recording, and opens that meeting's minutes", () => {
    session.state = RECORDING;
    draw();
    expect(screenText(tree!)).toContain("Recording");
    act(() => pills()[0]!.props.onPress());
    expect(vi.mocked(router.push).mock.calls).toEqual([
      [{ pathname: "/minutes-details", params: { id: "m1" } }],
    ]);
  });

  it("steps aside on that meeting's own minutes, and on no other's", () => {
    session.state = RECORDING;
    vi.mocked(usePathname).mockReturnValue("/minutes-details");
    vi.mocked(useGlobalSearchParams).mockReturnValue({ id: "m1" });
    expect(draw().toJSON()).toBeNull();
    act(() => tree?.unmount());
    vi.mocked(useGlobalSearchParams).mockReturnValue({ id: "m2" });
    expect(draw().toJSON()).not.toBeNull();
  });

  it("draws both when both have something to say", () => {
    session.state = RECORDING;
    connection.state = "OFFLINE";
    draw();
    expect(pills()).toHaveLength(2);
  });
});
