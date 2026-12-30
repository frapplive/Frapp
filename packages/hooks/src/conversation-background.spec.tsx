import { renderHook, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { useConversationBackground } from "./conversation-background";
import { createHookWrapper, createTestQueryClient } from "./test-utils";

it("reads a chapter channel's background, and none between chapters", async () => {
  const GET = vi.fn<(path: string) => Promise<unknown>>(async () => ({
    data: { paint: null, photo_url: null },
    error: undefined,
    response: { ok: true, status: 200 },
  }));
  const backgroundReads = () =>
    GET.mock.calls.filter(([path]) => path.includes("background"));
  const wrapper = createHookWrapper({
    client: { GET },
    queryClient: createTestQueryClient(),
    chapterId: "chapter-1",
  });
  const { result } = renderHook(
    () => useConversationBackground({ id: "c-shared", type: "COUNCIL_JOB" }),
    { wrapper },
  );
  expect(result.current).toBeNull();
  expect(backgroundReads()).toEqual([]);

  renderHook(() => useConversationBackground({ id: "c-own", type: "PUBLIC" }), {
    wrapper,
  });
  await waitFor(() => expect(backgroundReads()).not.toEqual([]));
});
