import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as router from "expo-router";
import AsyncStorage from "@react-native-async-storage/async-storage";

const scope = vi.hoisted(() => ({ chapterId: "ch-1" as string | null }));
vi.mock("@repo/hooks", async () => ({
  ...(await vi.importActual<typeof import("@repo/hooks")>("@repo/hooks")),
  useActiveChapterId: () => scope.chapterId,
}));

const { useKeepLastChannel } = await import("./last-channel");

const { __blur, __refocus } = router as unknown as {
  __blur: () => void;
  __refocus: () => void;
};

function Probe({
  viewerId,
  channelId,
}: {
  viewerId: string | null;
  channelId: string | null;
}) {
  useKeepLastChannel(viewerId, channelId);
  return null;
}

/** The writes, as [key, channel]. */
function writes(): [string, string][] {
  return vi
    .mocked(AsyncStorage.setItem)
    .mock.calls.map(([key, value]) => [key, value] as [string, string])
    .filter(([key]) => key.startsWith("frapp.chat.last-channel."));
}

/**
 * An open conversation is kept as the member's last channel, in either
 * Frapp (#7153; `spec/ui/mobile/navigation.md` § Launch).
 */
describe("keeping the last channel", () => {
  let tree: ReactTestRenderer | undefined;
  beforeEach(() => {
    vi.mocked(AsyncStorage.setItem).mockClear();
    scope.chapterId = "ch-1";
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
    act(() => __refocus());
  });

  it("keeps it per member and chapter, on focus and on a switch", () => {
    act(() => {
      tree = create(<Probe viewerId="u-1" channelId="a" />);
    });
    expect(writes()).toEqual([["frapp.chat.last-channel.u-1.ch-1", "a"]]);

    act(() => __blur());
    act(() => __refocus());
    act(() => tree?.update(<Probe viewerId="u-1" channelId="b" />));
    expect(writes().map(([, channel]) => channel)).toEqual(["a", "a", "b"]);
  });

  it("never saves the outgoing chapter's channel under the incoming chapter", () => {
    act(() => {
      tree = create(<Probe viewerId="u-1" channelId="a" />);
    });
    scope.chapterId = "ch-2";
    act(() => tree?.update(<Probe viewerId="u-1" channelId="a" />));
    expect(writes()).toEqual([["frapp.chat.last-channel.u-1.ch-1", "a"]]);
  });

  it("keeps nothing without a member or a channel", () => {
    act(() => {
      tree = create(<Probe viewerId={null} channelId="a" />);
    });
    act(() => tree?.update(<Probe viewerId="u-1" channelId={null} />));
    expect(writes()).toEqual([]);
  });
});
