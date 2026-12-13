/** @vitest-environment jsdom */
import { renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { useFounderChapterLink } from "./use-invites";
import { createHookWrapper, createTestQueryClient } from "./test-utils";

function wrapperWith(client: unknown) {
  return createHookWrapper({
    client,
    queryClient: createTestQueryClient(),
    chapterId: "chapter-1",
    displayName: "FounderLinkWrapper",
  });
}

describe("useFounderChapterLink (#6562)", () => {
  it("hands over the founder's own copy when there is one", async () => {
    const client = {
      GET: vi.fn().mockResolvedValue({
        data: { link: { token: "tok-1" } },
        error: undefined,
      }),
      POST: vi.fn(),
    };
    const { result } = renderHook(() => useFounderChapterLink(true), {
      wrapper: wrapperWith(client),
    });
    await waitFor(() =>
      expect(result.current).toEqual({ token: "tok-1", state: "ready" }),
    );
    expect(client.POST).not.toHaveBeenCalled();
  });

  it("makes the chapter's link once when the new chapter has none, then reads the copy", async () => {
    let made = false;
    const client = {
      GET: vi.fn(async () => ({
        data: { link: made ? { token: "tok-new" } : null },
        error: undefined,
      })),
      POST: vi.fn(async () => {
        made = true;
        return { data: {}, error: undefined };
      }),
    };
    const { result } = renderHook(() => useFounderChapterLink(true), {
      wrapper: wrapperWith(client),
    });
    await waitFor(() =>
      expect(result.current).toEqual({ token: "tok-new", state: "ready" }),
    );
    expect(client.POST).toHaveBeenCalledTimes(1);
    expect(client.POST).toHaveBeenCalledWith("/v1/invites/chapter-link", {
      body: {},
    });
  });

  it("asks nothing while it is off", () => {
    const client = { GET: vi.fn(), POST: vi.fn() };
    const { result } = renderHook(() => useFounderChapterLink(false), {
      wrapper: wrapperWith(client),
    });
    expect(result.current).toEqual({ token: null, state: "waiting" });
    expect(client.GET).not.toHaveBeenCalled();
  });
});
