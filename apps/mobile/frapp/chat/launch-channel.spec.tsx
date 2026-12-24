import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as router from "expo-router";
import AsyncStorage from "@react-native-async-storage/async-storage";

const state = vi.hoisted(() => ({
  viewerId: "u-1" as string | null,
  chapterId: "ch-1" as string | null,
  channels: {
    isSuccess: false,
    isError: false,
    data: undefined as unknown,
  },
  stored: null as string | null,
  tapPending: false,
}));

vi.mock("@repo/hooks", async () => {
  const landing = await vi.importActual<
    typeof import("@repo/hooks/landing-channel")
  >("@repo/hooks/landing-channel");
  return {
    landingChannelId: landing.landingChannelId,
    lastChannelLandingId: landing.lastChannelLandingId,
    lastChannelStorageKey: landing.lastChannelStorageKey,
    useViewerUserId: () => state.viewerId,
    useActiveChapterId: () => state.chapterId,
    useChannels: () => state.channels,
  };
});
vi.mock("@/lib/notifications/push", () => ({
  hasLaunchNotificationTap: () => state.tapPending,
}));

const { launchFromSignIn, resetChatLaunchForTests } =
  await import("@/lib/chat/last-channel");
const { useLaunchChannel } = await import("./launch-channel");

const { __blur, __refocus } = router as unknown as {
  __blur: () => void;
  __refocus: () => void;
};

const CHANNELS = [
  { id: "general", name: "general", is_default: true },
  { id: "rush", name: "rush" },
  { id: "old", name: "old", hidden: true },
];

const held: boolean[] = [];
function Probe({ open }: { open: (id: string) => void }) {
  held.push(useLaunchChannel(open));
  return null;
}

/** Lets the storage read answer. */
async function settle() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

/**
 * The Chat tab makes the launch jump to the last channel (#7153), once per
 * launch.
 */
describe("the launch into the last channel", () => {
  let tree: ReactTestRenderer | undefined;
  const open = vi.fn();
  beforeEach(() => {
    open.mockReset();
    held.length = 0;
    resetChatLaunchForTests();
    state.viewerId = "u-1";
    state.chapterId = "ch-1";
    state.channels = { isSuccess: true, isError: false, data: CHANNELS };
    state.stored = "rush";
    state.tapPending = false;
    vi.mocked(AsyncStorage.getItem).mockImplementation(
      async () => state.stored,
    );
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
    act(() => __refocus());
  });

  function render() {
    act(() => {
      tree = create(<Probe open={open} />);
    });
  }

  it("opens the last channel at launch", async () => {
    render();
    await settle();
    expect(open).toHaveBeenCalledTimes(1);
    expect(open).toHaveBeenCalledWith("rush");
  });

  it("opens nothing on a visit after the launch", async () => {
    render();
    await settle();
    expect(open).toHaveBeenCalledTimes(1);
    act(() => tree?.unmount());
    held.length = 0;
    render();
    await settle();
    expect(open).toHaveBeenCalledTimes(1);
    expect(held).not.toContain(true);
  });

  it("holds the list behind its skeleton until the channel is over it", async () => {
    render();
    expect(held[0]).toBe(true);
    await settle();
    expect(open).toHaveBeenCalledWith("rush");
    expect(held.at(-1)).toBe(true);
    act(() => __blur());
    expect(held.at(-1)).toBe(false);
  });

  it("lets the list show when there is no channel to open", async () => {
    state.stored = null;
    render();
    await settle();
    expect(open).not.toHaveBeenCalled();
    expect(held.at(-1)).toBe(false);
  });

  it("lands where the chapter does for someone who just signed in here", async () => {
    state.stored = null;
    launchFromSignIn();
    render();
    await settle();
    expect(open).toHaveBeenCalledTimes(1);
    expect(open).toHaveBeenCalledWith("general");
  });

  it("keeps the last channel over that, where this phone has one", async () => {
    launchFromSignIn();
    render();
    await settle();
    expect(open).toHaveBeenCalledWith("rush");
  });

  it("lets the list show at once when the list read fails", async () => {
    state.channels = { isSuccess: false, isError: false, data: undefined };
    render();
    expect(held.at(-1)).toBe(true);
    state.channels = { isSuccess: false, isError: true, data: undefined };
    act(() => tree?.update(<Probe open={open} />));
    expect(held.at(-1)).toBe(false);
  });

  it("waits for the list, then opens once, never again on a re-render", async () => {
    state.channels = { isSuccess: false, isError: false, data: undefined };
    render();
    await settle();
    expect(open).not.toHaveBeenCalled();

    state.channels = { isSuccess: true, isError: false, data: CHANNELS };
    act(() => tree?.update(<Probe open={open} />));
    await settle();
    expect(open).toHaveBeenCalledTimes(1);

    act(() => tree?.update(<Probe open={open} />));
    await settle();
    expect(open).toHaveBeenCalledTimes(1);
  });

  it("opens nothing for a channel hidden or gone since", async () => {
    state.stored = "old";
    render();
    await settle();
    expect(open).not.toHaveBeenCalled();

    resetChatLaunchForTests();
    act(() => tree?.unmount());
    state.stored = "deleted";
    render();
    await settle();
    expect(open).not.toHaveBeenCalled();
  });

  it("stands aside for a notification tap that launched the app", async () => {
    state.tapPending = true;
    render();
    expect(held[0]).toBe(false);
    await settle();
    expect(open).not.toHaveBeenCalled();
  });

  it("spends the jump when the list answers while the tab is out of focus", async () => {
    state.channels = { isSuccess: false, isError: false, data: undefined };
    render();
    act(() => __blur());
    state.channels = { isSuccess: true, isError: false, data: CHANNELS };
    act(() => tree?.update(<Probe open={open} />));
    // Back before the read would have answered: nothing opens.
    act(() => __refocus());
    await settle();
    expect(open).not.toHaveBeenCalled();
  });

  it("opens nothing once the member has left the tab before the read answers", async () => {
    render();
    act(() => __blur());
    await settle();
    expect(open).not.toHaveBeenCalled();
  });
});
