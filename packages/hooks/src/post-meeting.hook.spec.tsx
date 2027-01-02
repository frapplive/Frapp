import { createElement, type ReactNode } from "react";
import { act, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ POST: vi.fn(), PATCH: vi.fn() }));
vi.mock("./use-frapp-client", () => ({
  useFrappClient: () => api,
  useActiveChapterId: () => "chapter-1",
}));
vi.mock("./use-chapters", () => ({
  useCurrentChapter: () => ({ data: undefined }),
}));
vi.mock("./use-user", () => ({ usePermissionList: () => [] }));

import { usePostMeeting, useUpdateMeeting } from "./use-meetings";

/**
 * Post minutes asks for tasks, and for the To tell messages, only when the
 * new look's draft does (#6449, #7289, #7531): every post from the apps
 * before it posts as it always did.
 */
describe("usePostMeeting", () => {
  let queryClient: QueryClient;
  const wrapper = ({ children }: { children: ReactNode }) =>
    createElement(QueryClientProvider, { client: queryClient }, children);

  beforeEach(() => {
    queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
        mutations: { retry: false },
      },
    });
    api.POST.mockReset();
    api.POST.mockResolvedValue({
      data: { id: "m1", status: "posted" },
      error: undefined,
    });
  });

  it("reads the minutes again when someone else saved first, and for no other refusal", async () => {
    const { result } = renderHook(
      () => ({ post: usePostMeeting(), save: useUpdateMeeting() }),
      { wrapper },
    );
    const key = ["meetings", "chapter-1", "one", "m1"];
    const refusedWith = async (code: string) => {
      queryClient.setQueryData(key, { id: "m1" });
      const refusal = { data: undefined, error: { code, statusCode: 409 } };
      api.POST.mockResolvedValue(refusal);
      api.PATCH.mockResolvedValue(refusal);
      await act(async () => {
        await result.current.post
          .mutateAsync({ id: "m1", expectedUpdatedAt: "v1" })
          .catch(() => undefined);
      });
      const afterPost = queryClient.getQueryState(key)?.isInvalidated;
      queryClient.setQueryData(key, { id: "m1" });
      await act(async () => {
        await result.current.save
          .mutateAsync({ id: "m1", body: { expected_updated_at: "v1" } })
          .catch(() => undefined);
      });
      return [afterPost, queryClient.getQueryState(key)?.isInvalidated];
    };
    expect(await refusedWith("meeting.stale")).toEqual([true, true]);
    expect(await refusedWith("meeting.other")).toEqual([false, false]);
  });

  it("sends create_tasks only when asked", async () => {
    const { result } = renderHook(() => usePostMeeting(), { wrapper });
    await act(async () => {
      await result.current.mutateAsync({ id: "m1", expectedUpdatedAt: "v1" });
    });
    expect(api.POST).toHaveBeenLastCalledWith("/v1/meetings/{id}/post", {
      params: { path: { id: "m1" } },
      body: { expected_updated_at: "v1" },
    });
    await act(async () => {
      await result.current.mutateAsync({
        id: "m1",
        expectedUpdatedAt: "v2",
        createTasks: true,
      });
    });
    expect(api.POST).toHaveBeenLastCalledWith("/v1/meetings/{id}/post", {
      params: { path: { id: "m1" } },
      body: { expected_updated_at: "v2", create_tasks: true },
    });
  });

  it("sends send_messages only when asked, beside create_tasks (#7531)", async () => {
    const { result } = renderHook(() => usePostMeeting(), { wrapper });
    await act(async () => {
      await result.current.mutateAsync({
        id: "m1",
        expectedUpdatedAt: "v3",
        createTasks: true,
        sendMessages: true,
      });
    });
    expect(api.POST).toHaveBeenLastCalledWith("/v1/meetings/{id}/post", {
      params: { path: { id: "m1" } },
      body: {
        expected_updated_at: "v3",
        create_tasks: true,
        send_messages: true,
      },
    });
  });
});
