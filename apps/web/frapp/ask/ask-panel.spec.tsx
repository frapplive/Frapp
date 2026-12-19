import { renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  channelId: null as string | null,
  channels: [] as { id: string; name: string; type: string }[],
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/messages",
  useRouter: () => ({ push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("../shell/open-channel", () => ({
  useOpenChannel: () => ({ channelId: state.channelId }),
}));
vi.mock("@repo/hooks", () => ({
  useEvent: () => ({ data: undefined }),
  useTask: () => ({ data: undefined }),
  useChannels: () => ({ data: state.channels }),
}));
vi.mock("./ask-page", () => ({ AskConversationPane: () => null }));
vi.mock("./ask-host", () => ({ useAskHost: () => null }));

import { useAskPageOpened } from "./ask-panel";

/** What the web panel's chip names (#7997). */
describe("useAskPageOpened", () => {
  it("names an open channel, and never a direct conversation", () => {
    state.channels = [
      { id: "c1", name: "general", type: "PUBLIC" },
      { id: "d1", name: "dm-u1-u2", type: "DM" },
      { id: "g1", name: "group-dm-1700000000", type: "GROUP_DM" },
    ];
    state.channelId = "c1";
    expect(renderHook(() => useAskPageOpened()).result.current).toEqual({
      kind: "channel",
      id: "c1",
      name: "general",
    });
    state.channelId = "d1";
    expect(renderHook(() => useAskPageOpened()).result.current).toBeNull();
    state.channelId = "g1";
    expect(renderHook(() => useAskPageOpened()).result.current).toBeNull();
  });
});
