/** @vitest-environment jsdom */
import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { useCategoryAccessEdit } from "./category-access";
import { createHookWrapper } from "./test-utils";

/**
 * #7906: the who-can-see-and-post editor names what a save moves from
 * `GET /v1/channels/categories/{id}/followers`, not from the channels the
 * officer can read, and reads it again after a save, since the save is what
 * moves them.
 */
const RUSH = {
  id: "k1",
  name: "Rush",
  display_order: 0,
  who_can_see: ["tier:t1"],
  who_can_post: null,
};
const FOLLOWERS = "/v1/channels/categories/{id}/followers";

function fakeClient() {
  const GET = vi.fn(async (path: string) => {
    if (path === FOLLOWERS) {
      return {
        data: { channels: [{ id: "c1", name: "rush-week" }], hidden_count: 2 },
        error: undefined,
      };
    }
    if (path === "/v1/channels/categories/list") {
      return { data: [RUSH], error: undefined };
    }
    if (path === "/v1/channels/access-options") {
      return {
        data: [
          { entry: "tier:t1", kind: "tier", id: "t1", name: "Actives" },
          { entry: "role:r1", kind: "role", id: "r1", name: "Treasurer" },
        ],
        error: undefined,
      };
    }
    return { data: [], error: undefined };
  });
  const PATCH = vi.fn(async () => ({ data: RUSH, error: undefined }));
  return { GET, PATCH };
}

/** Each followers read's arguments: the path and its request options. */
const followerReads = (client: ReturnType<typeof fakeClient>) =>
  (client.GET.mock.calls as unknown[][]).filter(
    (call) => call[0] === FOLLOWERS,
  );

describe("useCategoryAccessEdit's followers (#7906)", () => {
  it("reads them from the followers route, for this category", async () => {
    const client = fakeClient();
    const { result } = renderHook(() => useCategoryAccessEdit(RUSH, vi.fn()), {
      wrapper: createHookWrapper({ client, chapterId: "chapter-1" }),
    });

    expect(result.current.following).toBeNull();
    await waitFor(() =>
      expect(result.current.following).toBe("#rush-week and 2 you can't see"),
    );
    expect(followerReads(client)[0]?.[1]).toMatchObject({
      params: { path: { id: "k1" } },
    });
  });

  it("reads them again after a save moves them", async () => {
    const client = fakeClient();
    const { result } = renderHook(() => useCategoryAccessEdit(RUSH, vi.fn()), {
      wrapper: createHookWrapper({ client, chapterId: "chapter-1" }),
    });
    await waitFor(() => expect(result.current.following).not.toBeNull());
    expect(followerReads(client)).toHaveLength(1);

    await act(async () => {
      await result.current.change("see", ["tier:t1", "role:r1"]);
    });

    expect(client.PATCH).toHaveBeenCalled();
    await waitFor(() => expect(followerReads(client)).toHaveLength(2));
  });
});
