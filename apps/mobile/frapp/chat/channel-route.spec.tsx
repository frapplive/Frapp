import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const route = vi.hoisted(() => ({
  params: {} as Record<string, string | undefined>,
  setParams: vi.fn(),
}));

vi.mock("expo-router", () => ({
  useLocalSearchParams: () => route.params,
  useNavigation: () => ({ setParams: route.setParams }),
}));
vi.mock("@/frapp/chat/channel-screen", () => ({ ChannelScreen: () => null }));
vi.mock("@/frapp/ui/states", () => ({ EmptyLine: () => null }));

import NewFrappChannel from "@/app/(app)/(frapp)/x/channel";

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

  it("drops landing once the launch jump has opened it", () => {
    route.params = { channel: "ch1", landing: "1" };
    act(() => {
      tree = create(<NewFrappChannel />);
    });
    expect(route.setParams).toHaveBeenCalledWith({ landing: undefined });
  });

  it("leaves the route alone for any other open", () => {
    route.params = { channel: "ch1" };
    act(() => {
      tree = create(<NewFrappChannel />);
    });
    expect(route.setParams).not.toHaveBeenCalled();
  });
});
