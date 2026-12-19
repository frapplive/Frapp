import { renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  path: "/messages",
  search: "",
  channelId: null as string | null,
}));

vi.mock("next/navigation", () => ({
  usePathname: () => state.path,
  useRouter: () => ({ push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(state.search),
}));
vi.mock("../shell/open-channel", () => ({
  useOpenChannel: () => ({ channelId: state.channelId }),
}));
// The shared rule names the record (`useAskOpenedRecord`, its own spec);
// here it hands back what the page asked for.
vi.mock("@repo/hooks", () => ({
  useAskOpenedRecord: (opened: { kind: string; id: string } | null) =>
    opened ? { ...opened, name: "named" } : null,
}));
vi.mock("./ask-page", () => ({ AskConversationPane: () => null }));
vi.mock("./ask-host", () => ({ useAskHost: () => null }));

import { PLACE_PATHS } from "../shell/pages";
import { useAskPageOpened } from "./ask-panel";

const opened = () => renderHook(() => useAskPageOpened()).result.current;

/** Which record the page beside the web panel has open (#7997). */
describe("useAskPageOpened", () => {
  it("reads the open channel in chat", () => {
    state.path = "/messages";
    state.search = "";
    state.channelId = "c1";
    expect(opened()).toEqual({ kind: "channel", id: "c1", name: "named" });
  });

  it("reads Calendar's open event, then its open task", () => {
    state.channelId = null;
    state.path = PLACE_PATHS.calendar;
    state.search = "event=e1";
    expect(opened()).toEqual({ kind: "event", id: "e1", name: "named" });
    state.search = "task=t1";
    expect(opened()).toEqual({ kind: "task", id: "t1", name: "named" });
  });

  it("has nothing open elsewhere", () => {
    state.path = "/directory";
    state.search = "event=e1";
    state.channelId = null;
    expect(opened()).toBeNull();
  });
});
