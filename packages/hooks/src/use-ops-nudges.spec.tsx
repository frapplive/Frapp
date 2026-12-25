import type { QueryClient } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { accessibleChaptersQuery } from "./use-chapters";
import { useDismissOpsNudge } from "./use-members";
import { createHookWrapper, createTestQueryClient } from "./test-utils";

const CHAPTER_ID = "chapter-abc";
const DISMISS_PATH = "/v1/members/me/ops-nudges/dismiss";

function makeWrapper(queryClient: QueryClient, mockClient: unknown) {
  return createHookWrapper({
    client: mockClient,
    queryClient,
    chapterId: CHAPTER_ID,
    displayName: "OpsNudgeWrapper",
  });
}

/**
 * The dismiss mutation's `scope` is the *only* thing preventing a lost update
 * (#492).
 *
 * The server appends to `members.dismissed_ops_nudges` read-modify-write, and
 * dismissing one nudge falls the next one through immediately — a fresh dismiss
 * control lands under the cursor in the same spot, so two writes really can
 * overlap. Two writes that both read the pre-write array end with the later one
 * erasing the earlier key, and the symptom is invisible in CI and easy to
 * dismiss in the field as ordinary optimistic-UI drift: one already-dismissed
 * card quietly reappearing next session.
 *
 * This is pinned here rather than in the component test because the component
 * mocks `useDismissOpsNudge` wholesale — no real mutation cache, so nothing
 * there can observe serialization. An earlier revision guarded the race by
 * disabling the control while `isPending`, and that guard *was* tested; when it
 * was replaced with `scope` (a disabled control greys out the successor card for
 * the whole retry window, and indefinitely offline — a dead-end control), the
 * coverage did not move with it. Deleting the one-line option would otherwise
 * leave every test in the repo green.
 */
describe("useDismissOpsNudge serialization", () => {
  it("does not start the second dismissal until the first has resolved", async () => {
    let releaseFirst: (() => void) | undefined;
    const started: string[] = [];

    const PATCH = vi.fn(
      (path: string, init: { body: { module_key: string } }) => {
        started.push(init.body.module_key);
        if (path === DISMISS_PATH && started.length === 1) {
          return new Promise((resolve) => {
            releaseFirst = () => resolve({ data: {}, error: undefined });
          });
        }
        return Promise.resolve({ data: {}, error: undefined });
      },
    );

    const queryClient = createTestQueryClient();
    const { result } = renderHook(() => useDismissOpsNudge(), {
      wrapper: makeWrapper(queryClient, { PATCH }),
    });

    // Fire both without awaiting either — the overlap the real flow produces.
    act(() => {
      result.current.mutate({ module_key: "dues" });
      result.current.mutate({ module_key: "events" });
    });

    // The load-bearing assertion. Without a shared `scope` both requests are in
    // flight here and both read the same pre-write array on the server.
    await waitFor(() => expect(started).toEqual(["dues"]));
    expect(PATCH).toHaveBeenCalledTimes(1);

    act(() => releaseFirst?.());

    // Only now may the second run — so its read sees the first write.
    await waitFor(() => expect(started).toEqual(["dues", "events"]));
  });

  it("sends the module key to the dismiss route", async () => {
    const PATCH = vi.fn().mockResolvedValue({ data: {}, error: undefined });
    const queryClient = createTestQueryClient();
    const { result } = renderHook(() => useDismissOpsNudge(), {
      wrapper: makeWrapper(queryClient, { PATCH }),
    });

    await act(async () => {
      await result.current.mutateAsync({ module_key: "points" });
    });

    expect(PATCH).toHaveBeenCalledWith(DISMISS_PATH, {
      body: { module_key: "points", dismissed: true },
    });
  });

  // Hide first steps is gone on the press, and back if the save fails (#6563).
  it("marks this chapter's membership at once, and Undo unmarks it", async () => {
    let finish: (() => void) | undefined;
    const PATCH = vi.fn(
      () =>
        new Promise((resolve) => {
          finish = () => resolve({ data: {}, error: undefined });
        }),
    );
    const queryClient = createTestQueryClient();
    const key = accessibleChaptersQuery({} as never).queryKey;
    queryClient.setQueryData<unknown>(key, [
      { chapter_id: CHAPTER_ID, dismissed_ops_nudges: ["dues"] },
      { chapter_id: "other", dismissed_ops_nudges: [] },
    ]);
    const { result } = renderHook(() => useDismissOpsNudge(), {
      wrapper: makeWrapper(queryClient, { PATCH }),
    });
    const kept = () =>
      queryClient
        .getQueryData<{ dismissed_ops_nudges: string[] }[]>(key)!
        .map((row) => row.dismissed_ops_nudges);

    act(() => result.current.mutate({ module_key: "setup-checklist" }));
    await waitFor(() =>
      expect(kept()).toEqual([["dues", "setup-checklist"], []]),
    );
    await waitFor(() => expect(finish).toBeDefined());
    act(() => finish!());

    act(() =>
      result.current.mutate({
        module_key: "setup-checklist",
        dismissed: false,
      }),
    );
    await waitFor(() => expect(kept()).toEqual([["dues"], []]));
  });

  it("brings the card back when the save fails", async () => {
    const PATCH = vi.fn().mockResolvedValue({ error: new Error("down") });
    const queryClient = createTestQueryClient();
    const key = accessibleChaptersQuery({} as never).queryKey;
    queryClient.setQueryData<unknown>(key, [
      { chapter_id: CHAPTER_ID, dismissed_ops_nudges: ["dues"] },
    ]);
    const { result } = renderHook(() => useDismissOpsNudge(), {
      wrapper: makeWrapper(queryClient, { PATCH }),
    });

    await act(async () => {
      await result.current
        .mutateAsync({ module_key: "setup-checklist" })
        .catch(() => undefined);
    });

    expect(queryClient.getQueryData(key)).toEqual([
      { chapter_id: CHAPTER_ID, dismissed_ops_nudges: ["dues"] },
    ]);
  });
});
