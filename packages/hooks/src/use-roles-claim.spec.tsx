import { QueryClient } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { useClaimPresidency } from "./use-roles";
import { myPermissionsQueryKey } from "./use-user";
import { createHookWrapper } from "./test-utils";

describe("useClaimPresidency", () => {
  it("re-reads the claimer's own permissions, so the President's tools open at once (#7517)", async () => {
    const queryClient = new QueryClient();
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");
    const POST = vi.fn().mockResolvedValue({ data: {}, error: null });
    const { result } = renderHook(() => useClaimPresidency(), {
      wrapper: createHookWrapper({
        client: { POST },
        queryClient,
        chapterId: "chapter-1",
        displayName: "ClaimPresidencyWrapper",
      }),
    });

    await act(async () => {
      await result.current.mutateAsync();
    });

    expect(POST).toHaveBeenCalledWith("/v1/roles/claim-presidency", {});
    for (const queryKey of [
      ["roles", "chapter-1"],
      ["members", "chapter-1"],
      ["chapters", "current", "chapter-1"],
      myPermissionsQueryKey("chapter-1"),
    ]) {
      expect(invalidate).toHaveBeenCalledWith({ queryKey });
    }
  });
});
