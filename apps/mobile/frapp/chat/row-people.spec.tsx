import { act, create } from "react-test-renderer";
import { router } from "expo-router";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@repo/hooks/use-chat", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-chat")>()),
  useAuthorAvatars: () => ({ data: undefined }),
  useChannels: () => ({ data: [] }),
}));
vi.mock("@repo/hooks/use-members", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-members")>()),
  useChapterRoster: () => ({ data: undefined }),
  useMemberDisplayNames: () => ({
    nameFor: () => null,
    chatNameFor: () => null,
    avatarFor: () => null,
    avatarTintFor: () => null,
    roleColorFor: () => null,
    isPending: false,
  }),
}));
vi.mock("@repo/hooks/use-chat-background", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-chat-background")>()),
  useHolidayFlair: () => false,
  useHanukkahCandles: () => false,
}));

import { useRowPeople } from "./row-people";

/**
 * A name or face tapped in a conversation (#7546): your own opens your
 * Profile tab, gone down to, as the Directory's row does; anyone else's
 * their member page, pushed.
 */
describe("useRowPeople's openProfile", () => {
  beforeEach(() => {
    vi.mocked(router.push).mockClear();
    vi.mocked(router.dismissTo).mockClear();
  });

  const people = () => {
    let held: ReturnType<typeof useRowPeople> | undefined;
    function Probe() {
      held = useRowPeople({ channelId: "c1", messages: [], viewerId: "me" });
      return null;
    }
    act(() => {
      create(<Probe />);
    });
    return held!;
  };

  it("opens your own Profile tab", () => {
    people().openProfile!("me");
    expect(router.dismissTo).toHaveBeenCalledWith("/profile");
    expect(router.push).not.toHaveBeenCalled();
  });

  it("pushes anyone else's page", () => {
    people().openProfile!("u2");
    expect(router.push).toHaveBeenCalledWith("/member?member=u2");
  });
});
