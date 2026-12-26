/** @vitest-environment jsdom */
import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  signedIn: true,
  chapter: undefined as
    { kind?: string; enabled_modules: Record<string, boolean> } | undefined,
  supabase: { id: "client" } as { id: string } | null,
  attach: vi.fn(),
  detach: vi.fn(),
  live: [] as { attach: unknown; enabled?: boolean }[],
}));

vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useCurrentChapter: ({ enabled }: { enabled: boolean }) => ({
    data: enabled ? state.chapter : undefined,
  }),
}));
vi.mock("@repo/hooks/use-rush-bid-vote", () => ({
  useRushBidVoteLive: (options: { attach: unknown; enabled?: boolean }) => {
    state.live.push(options);
  },
}));
vi.mock("@repo/chat-core/topic-attach", () => ({
  attachTopicChannel: (...args: unknown[]) => {
    state.attach(...args);
    return state.detach;
  },
}));
vi.mock("@/lib/supabase", () => ({ getSupabaseClient: () => state.supabase }));
vi.mock("@/lib/use-is-api-authenticated", () => ({
  useIsApiAuthenticated: () => state.signedIn,
}));

const { attachBidVote, useBidVoteLiveRuntime } =
  await import("./use-bid-vote-live");

beforeEach(() => {
  state.signedIn = true;
  state.chapter = { kind: "chapter", enabled_modules: { rush: true } };
  state.supabase = { id: "client" };
  state.attach.mockClear();
  state.live.length = 0;
});

const enabled = () => state.live.at(-1)?.enabled;

describe("useBidVoteLiveRuntime (#7674)", () => {
  it("listens for a signed-in member of a chapter with Recruitment on", () => {
    renderHook(() => useBidVoteLiveRuntime());
    expect(enabled()).toBe(true);
  });

  it.each([
    ["signed out", () => (state.signedIn = false)],
    ["before the chapter is read", () => (state.chapter = undefined)],
    [
      "in a council",
      () =>
        (state.chapter = { kind: "council", enabled_modules: { rush: true } }),
    ],
    [
      "with Recruitment off",
      () =>
        (state.chapter = { kind: "chapter", enabled_modules: { rush: false } }),
    ],
  ])("doesn't listen %s", (_when, arrange) => {
    arrange();
    renderHook(() => useBidVoteLiveRuntime());
    expect(enabled()).toBe(false);
  });

  it("joins through the shared attach on the app's client, the one an open vote page is given", () => {
    const { rerender } = renderHook(() => useBidVoteLiveRuntime());
    rerender();
    const [first, second] = state.live;
    expect(first!.attach).toBe(attachBidVote);
    expect(second!.attach).toBe(attachBidVote);

    const configure = vi.fn();
    const options = { private: true };
    const attach = attachBidVote as (...args: unknown[]) => () => void;
    expect(attach("bid-vote:c1", configure, options)).toBe(state.detach);
    const [client, topic, build, passed] = state.attach.mock.calls[0]!;
    expect(client).toBe(state.supabase);
    expect(topic).toBe("bid-vote:c1");
    expect(passed).toBe(options);
    const channel = { on: vi.fn() };
    expect((build as (c: unknown) => unknown)(channel)).toBe(channel);
    expect(configure).toHaveBeenCalledWith(channel);

    state.supabase = null;
    state.attach.mockClear();
    attach("bid-vote:c1", configure, options)();
    expect(state.attach).not.toHaveBeenCalled();
  });
});
