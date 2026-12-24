import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const route = vi.hoisted(() => ({
  params: {} as Record<string, string | undefined>,
  setParams: vi.fn(),
  /** What is told that the screen is up, once it is. */
  isUp: new Set<() => void>(),
  /** The props the screen was last drawn with. */
  screen: null as Record<string, unknown> | null,
}));

vi.mock("expo-router", () => ({
  useLocalSearchParams: () => route.params,
  useNavigation: () => ({
    setParams: route.setParams,
    addListener: (event: string, heard: () => void) => {
      if (event === "transitionEnd") route.isUp.add(heard);
      return () => route.isUp.delete(heard);
    },
  }),
}));
vi.mock("@/frapp/chat/channel-screen", () => ({
  ChannelScreen: (props: Record<string, unknown>) => {
    route.screen = props;
    return null;
  },
}));
vi.mock("@/frapp/ui/states", () => ({ EmptyLine: () => null }));

import NewFrappChannel from "@/app/(app)/channel";

/**
 * One channel's route (#6851). The launch jump opens it with `landing`, for
 * no slide (#7153); the param comes off the route once it has landed, so
 * going back slides as from any other channel.
 */
describe("the new Frapp's channel route", () => {
  let tree: ReactTestRenderer | undefined;
  beforeEach(() => {
    route.setParams.mockClear();
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  it("drops landing once the launch jump has opened it, and not before it is up", () => {
    route.params = { channel: "ch1", landing: "1" };
    act(() => {
      tree = create(<NewFrappChannel />);
    });
    expect(route.setParams).not.toHaveBeenCalled();
    act(() => route.isUp.forEach((heard) => heard()));
    expect(route.setParams).toHaveBeenCalledWith({ landing: undefined });
  });

  it("opens at the member's place from the swipe, and keeps it once resume is dropped (#7155)", () => {
    route.params = { channel: "ch1", resume: "1" };
    act(() => {
      tree = create(<NewFrappChannel />);
    });
    expect(route.screen?.resume).toBe(true);
    expect(route.setParams).toHaveBeenCalledWith({ resume: undefined });
    // The param is off the route; the screen still opened as resumed.
    route.params = { channel: "ch1" };
    act(() => tree!.update(<NewFrappChannel />));
    expect(route.screen?.resume).toBe(true);
  });

  it("leaves the route alone for any other open", () => {
    route.params = { channel: "ch1" };
    act(() => {
      tree = create(<NewFrappChannel />);
    });
    expect(route.setParams).not.toHaveBeenCalled();
    expect(route.screen?.resume).toBe(false);
  });
});
