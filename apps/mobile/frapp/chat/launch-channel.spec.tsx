import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as router from "expo-router";
import AsyncStorage from "@react-native-async-storage/async-storage";

const state = vi.hoisted(() => ({
  viewerId: "u-1" as string | null,
  chapterId: "ch-1" as string | null,
  channels: {
    isSuccess: false,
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

const { resetChatLaunchForTests, takeChatLaunch } =
  await import("@/lib/chat/last-channel");
const { useNewFrappLaunchChannel } = await import("./launch-channel");

const { __blur, __refocus } = router as unknown as {
  __blur: () => void;
  __refocus: () => void;
};

const CHANNELS = [
  { id: "general", name: "general", is_default: true },
  { id: "rush", name: "rush" },
  { id: "old", name: "old", hidden: true },
];

function Probe({ open }: { open: (id: string) => void }) {
  useNewFrappLaunchChannel(open);
  return null;
}

/** Lets the storage read answer. */
async function settle() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

/**
 * The new Frapp's Chat tab makes the launch jump to the last channel that a
 * launch into the new Frapp hands it (#7153; `spec/ui/cutover.md`).
 */
describe("the new Frapp's launch into the last channel", () => {
  let tree: ReactTestRenderer | undefined;
  const open = vi.fn();
  beforeEach(() => {
    open.mockReset();
    resetChatLaunchForTests();
    state.viewerId = "u-1";
    state.chapterId = "ch-1";
    state.channels = { isSuccess: true, data: CHANNELS };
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

  it("opens the last channel once launch was handed to the new Frapp", async () => {
    takeChatLaunch();
    render();
    await settle();
    expect(open).toHaveBeenCalledTimes(1);
    expect(open).toHaveBeenCalledWith("rush");
  });

  it("opens nothing on a visit that wasn't a launch", async () => {
    render();
    await settle();
    expect(open).not.toHaveBeenCalled();
  });

  it("waits for the list, then opens once, never again on a re-render", async () => {
    takeChatLaunch();
    state.channels = { isSuccess: false, data: undefined };
    render();
    await settle();
    expect(open).not.toHaveBeenCalled();

    state.channels = { isSuccess: true, data: CHANNELS };
    act(() => tree?.update(<Probe open={open} />));
    await settle();
    expect(open).toHaveBeenCalledTimes(1);

    act(() => tree?.update(<Probe open={open} />));
    await settle();
    expect(open).toHaveBeenCalledTimes(1);
  });

  it("opens nothing for a channel hidden or gone since", async () => {
    takeChatLaunch();
    state.stored = "old";
    render();
    await settle();
    expect(open).not.toHaveBeenCalled();

    resetChatLaunchForTests();
    act(() => tree?.unmount());
    takeChatLaunch();
    state.stored = "deleted";
    render();
    await settle();
    expect(open).not.toHaveBeenCalled();
  });

  it("stands aside for a notification tap that launched the app", async () => {
    takeChatLaunch();
    state.tapPending = true;
    render();
    await settle();
    expect(open).not.toHaveBeenCalled();
  });

  it("opens nothing once the member has left the tab before the read answers", async () => {
    takeChatLaunch();
    render();
    act(() => __blur());
    await settle();
    expect(open).not.toHaveBeenCalled();
  });
});
