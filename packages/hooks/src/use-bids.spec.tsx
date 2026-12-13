import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";
import {
  bidKeys,
  useAcceptBid,
  useAcceptedBidHouse,
  useBidNight,
  useBidPreview,
  useDeclineBid,
  useDisownBidConfirmation,
  useMyBids,
} from "./use-bids";
import { createHookWrapper } from "./test-utils";

/**
 * A yes to a bid (#6561): the token rides in a POST body, never a URL; a
 * yes or a no refreshes the bids it touched; bid night reads the active
 * chapter's counts.
 */

const TOKEN = "t".repeat(43);

function wrapperFor(client: unknown, chapterId: string | null = null) {
  const queryClient = new QueryClient();
  return {
    queryClient,
    wrapper: createHookWrapper({
      client,
      queryClient,
      chapterId,
      displayName: "Wrapper",
    }),
  };
}

describe("useBidPreview", () => {
  it("asks nothing without a token", () => {
    const POST = vi.fn();
    const { result } = renderHook(() => useBidPreview(null), {
      wrapper: wrapperFor({ POST }).wrapper,
    });
    expect(result.current.fetchStatus).toBe("idle");
    expect(POST).not.toHaveBeenCalled();
  });

  it("sends the token in the body and doesn't retry a 404", async () => {
    const POST = vi
      .fn()
      .mockResolvedValue({ data: undefined, error: { statusCode: 404 } });
    const { result } = renderHook(() => useBidPreview(TOKEN), {
      wrapper: wrapperFor({ POST }).wrapper,
    });
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(POST).toHaveBeenCalledTimes(1);
    expect(POST).toHaveBeenCalledWith("/v1/bids/preview", {
      body: { token: TOKEN },
      signal: expect.any(AbortSignal),
    });
  });
});

describe("useMyBids", () => {
  it("waits for a signed-in account, then reads the caller's own bids", async () => {
    const GET = vi.fn().mockResolvedValue({ data: [], error: undefined });
    const signedOut = renderHook(() => useMyBids(null), {
      wrapper: wrapperFor({ GET }).wrapper,
    });
    expect(signedOut.result.current.fetchStatus).toBe("idle");
    const { result } = renderHook(() => useMyBids("user-1"), {
      wrapper: wrapperFor({ GET }).wrapper,
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(GET).toHaveBeenCalledWith("/v1/bids/mine", {
      signal: expect.any(AbortSignal),
    });
  });
});

describe("useAcceptBid", () => {
  it("posts the yes and refreshes the bid it answered", async () => {
    const POST = vi.fn().mockResolvedValue({
      data: { status: "joined", chapter_id: "ch-1", member_id: "m-1" },
      error: undefined,
    });
    const { wrapper, queryClient } = wrapperFor({ POST });
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");
    const { result } = renderHook(() => useAcceptBid(), { wrapper });
    await act(() =>
      result.current.mutateAsync({ token: TOKEN, accept_terms: true }),
    );
    expect(POST).toHaveBeenCalledWith("/v1/bids/accept", {
      body: { token: TOKEN, accept_terms: true },
    });
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: bidKeys.preview(TOKEN),
    });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["chapters"] });
  });

  it("joins nothing on wrong_account", async () => {
    const POST = vi.fn().mockResolvedValue({
      data: { status: "wrong_account", masked_email: "l•••@state.edu" },
      error: undefined,
    });
    const { wrapper, queryClient } = wrapperFor({ POST });
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");
    const { result } = renderHook(() => useAcceptBid(), { wrapper });
    await act(() => result.current.mutateAsync({ bid_id: "cand-1" }));
    expect(invalidate).not.toHaveBeenCalledWith({ queryKey: ["chapters"] });
  });
});

describe("useDeclineBid", () => {
  it("says no with the link, or by id when signed in", async () => {
    const POST = vi
      .fn()
      .mockResolvedValue({ data: { status: "declined" }, error: undefined });
    const { result } = renderHook(() => useDeclineBid(), {
      wrapper: wrapperFor({ POST }).wrapper,
    });
    await act(() =>
      result.current.mutateAsync({ token: TOKEN, note: "Thanks, Dev" }),
    );
    expect(POST).toHaveBeenLastCalledWith("/v1/bids/decline", {
      body: { token: TOKEN, note: "Thanks, Dev" },
    });
    await act(() => result.current.mutateAsync({ bid_id: "cand-1" }));
    expect(POST).toHaveBeenLastCalledWith("/v1/bids/mine/decline", {
      body: { bid_id: "cand-1", note: null },
    });
  });
});

describe("useDisownBidConfirmation", () => {
  it("posts That wasn't me with the token in the body", async () => {
    const POST = vi.fn().mockResolvedValue({
      data: { status: "disowned", chapter_name: "Northfield" },
      error: undefined,
    });
    const { result } = renderHook(() => useDisownBidConfirmation(), {
      wrapper: wrapperFor({ POST }).wrapper,
    });
    await expect(act(() => result.current.mutateAsync(TOKEN))).resolves.toEqual(
      { status: "disowned", chapter_name: "Northfield" },
    );
    expect(POST).toHaveBeenCalledWith("/v1/rush/bid-confirmations/disown", {
      body: { token: TOKEN },
    });
  });
});

describe("useBidNight", () => {
  it("reads the active chapter's bid night, and nothing without one", async () => {
    const GET = vi.fn().mockResolvedValue({
      data: {
        class: null,
        yes: 2,
        out: 5,
        expired: 1,
        house: null,
        bid_url: "https://app.frapp.live/bid",
      },
      error: undefined,
    });
    const none = renderHook(() => useBidNight(), {
      wrapper: wrapperFor({ GET }).wrapper,
    });
    expect(none.result.current.fetchStatus).toBe("idle");
    const { result } = renderHook(() => useBidNight(), {
      wrapper: wrapperFor({ GET }, "ch-1").wrapper,
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toMatchObject({ yes: 2, out: 5 });
    expect(GET).toHaveBeenCalledWith("/v1/rush/bid-night", {
      signal: expect.any(AbortSignal),
    });
  });
});

describe("useAcceptedBidHouse", () => {
  const accepted = { status: "accepted", chapter: { id: "ch-1" } };
  const house = {
    classes: [{ id: "class-spring", name: "Spring 2027" }],
    members: [
      {
        id: "m1",
        user_id: "u1",
        display_name: "Dev Shah",
        avatar_url: null,
        pledge_class_id: "class-spring",
        joined_at: "2026-01-01T00:00:00Z",
      },
    ],
    invited_pending: 0,
    viewer_member_id: "m1",
  };

  it("reads the member's own house for an accepted bid in the active chapter", async () => {
    const GET = vi.fn().mockResolvedValue({ data: house, error: undefined });
    const { result } = renderHook(() => useAcceptedBidHouse(accepted, true), {
      wrapper: wrapperFor({ GET }, "ch-1").wrapper,
    });
    await waitFor(() => expect(result.current).not.toBeNull());
    expect(GET).toHaveBeenCalledWith("/v1/house", expect.anything());
    expect(result.current?.residents.map((r) => r.id)).toEqual(["m1"]);
  });

  it("reads nothing signed out, in another chapter, or for an open bid", () => {
    const GET = vi.fn();
    const cases: [typeof accepted, boolean, string][] = [
      [accepted, false, "ch-1"],
      [accepted, true, "ch-2"],
      [{ ...accepted, status: "open" }, true, "ch-1"],
    ];
    for (const [bid, signedIn, chapter] of cases) {
      const { result } = renderHook(() => useAcceptedBidHouse(bid, signedIn), {
        wrapper: wrapperFor({ GET }, chapter).wrapper,
      });
      expect(result.current).toBeNull();
    }
    expect(GET).not.toHaveBeenCalled();
  });
});
