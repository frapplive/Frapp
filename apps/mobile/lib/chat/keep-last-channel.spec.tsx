import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as router from "expo-router";
import AsyncStorage from "@react-native-async-storage/async-storage";

const scope = vi.hoisted(() => ({ chapterId: "ch-1" as string | null }));
vi.mock("@repo/hooks", async () => ({
  ...(await vi.importActual<typeof import("@repo/hooks")>("@repo/hooks")),
  useActiveChapterId: () => scope.chapterId,
}));

const { readRecentChannels, useKeepLastChannel } =
  await import("./last-channel");

const { __blur, __refocus } = router as unknown as {
  __blur: () => void;
  __refocus: () => void;
};

function Probe({
  viewerId,
  channelId,
  inSearch = true,
}: {
  viewerId: string | null;
  channelId: string | null;
  inSearch?: boolean;
}) {
  useKeepLastChannel(viewerId, channelId, inSearch);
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
 * An open conversation is kept as the member's last channel, which the swipe
 * left on Chat home brings back (`swipe-to-last.ts`).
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
    // The new chapter's list doesn't hold the channel.
    act(() =>
      tree?.update(<Probe viewerId="u-1" channelId="a" inSearch={false} />),
    );
    expect(writes()).toEqual([["frapp.chat.last-channel.u-1.ch-1", "a"]]);
  });

  it("lists it in Search's Recently opened once it is known to be a channel", async () => {
    const store = new Map<string, string>();
    vi.mocked(AsyncStorage.getItem).mockImplementation(
      async (key: string) => store.get(key) ?? null,
    );
    vi.mocked(AsyncStorage.setItem).mockImplementation(
      async (key: string, value: string) => {
        store.set(key, value);
      },
    );
    act(() => {
      tree = create(<Probe viewerId="u-1" channelId="a" inSearch={false} />);
    });
    expect(await readRecentChannels("u-1", "ch-1")).toEqual([]);
    act(() => tree?.update(<Probe viewerId="u-1" channelId="a" />));
    expect(await readRecentChannels("u-1", "ch-1")).toEqual(["a"]);
  });

  it("keeps nothing without a member or a channel", () => {
    act(() => {
      tree = create(<Probe viewerId={null} channelId="a" />);
    });
    act(() => tree?.update(<Probe viewerId="u-1" channelId={null} />));
    expect(writes()).toEqual([]);
  });
});
