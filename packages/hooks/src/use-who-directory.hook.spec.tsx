import { renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { createHookWrapper, createTestQueryClient } from "./test-utils";
import { rosterQueryKey } from "./use-members";
import { useWhoDirectory } from "./use-who-directory";

/** A client whose `GET` answers each path from `answers`, or fails it. */
function clientAnswering(answers: Record<string, unknown>) {
  return {
    GET: vi.fn((path: string) =>
      Promise.resolve(
        path in answers
          ? { data: answers[path] }
          : { error: { message: `${path} is out` } },
      ),
    ),
  };
}

const ROSTER = [{ user_id: "u-1", display_name: "Jo" }];
const SETS = { "/v1/roles": [], "/v1/role-tiers": [], "/v1/groups": [] };

describe("useWhoDirectory (#5502)", () => {
  it("stands the roster in for the people while the members read is out", async () => {
    const client = clientAnswering({ "/v1/members/roster": ROSTER, ...SETS });
    const wrapper = createHookWrapper({ client, chapterId: "chapter-1" });

    const { result } = renderHook(() => useWhoDirectory(), { wrapper });

    await waitFor(() => expect(result.current.people).toBe("ready"));
    expect(result.current.directory.everyoneIds).toEqual(["u-1"]);
    // Roles count nobody without the members read, so that tab says so.
    expect(result.current.sets).toBe("error");
  });

  it("waits for the members read rather than draw the roster first", async () => {
    // The roster answers; the members read never does.
    const client = {
      GET: vi.fn((path: string) =>
        path === "/v1/members"
          ? new Promise(() => {})
          : Promise.resolve({
              data: path === "/v1/members/roster" ? ROSTER : [],
            }),
      ),
    };
    const queryClient = createTestQueryClient();
    const wrapper = createHookWrapper({
      client,
      queryClient,
      chapterId: "chapter-1",
    });

    const { result } = renderHook(() => useWhoDirectory(), { wrapper });

    // The roster has landed.
    await waitFor(() =>
      expect(queryClient.getQueryData(rosterQueryKey("chapter-1"))).toEqual(
        ROSTER,
      ),
    );
    expect(result.current.people).toBe("loading");
    expect(result.current.sets).toBe("loading");
    expect(result.current.directory.everyoneIds).toEqual([]);
  });

  it("is still loading while the roster is out for the failed members", async () => {
    const client = {
      GET: vi.fn((path: string) =>
        path === "/v1/members/roster"
          ? new Promise(() => {})
          : Promise.resolve(
              path === "/v1/members"
                ? { error: { message: "out" } }
                : { data: [] },
            ),
      ),
    };
    const wrapper = createHookWrapper({ client, chapterId: "chapter-1" });

    const { result } = renderHook(() => useWhoDirectory(), { wrapper });

    await waitFor(() => expect(result.current.sets).toBe("error"));
    expect(result.current.people).toBe("loading");
  });

  it("says the people are out only when the roster is out too", async () => {
    const client = clientAnswering(SETS);
    const wrapper = createHookWrapper({ client, chapterId: "chapter-1" });

    const { result } = renderHook(() => useWhoDirectory(), { wrapper });

    await waitFor(() => expect(result.current.people).toBe("error"));
    expect(result.current.directory.everyoneIds).toEqual([]);
  });

  it("reads the people again on retry", async () => {
    const client = clientAnswering(SETS);
    const wrapper = createHookWrapper({ client, chapterId: "chapter-1" });
    const { result } = renderHook(() => useWhoDirectory(), { wrapper });
    await waitFor(() => expect(result.current.people).toBe("error"));
    const reads = (path: string) =>
      client.GET.mock.calls.filter(([called]) => called === path).length;
    expect(reads("/v1/members")).toBe(1);

    result.current.retry();

    await waitFor(() => expect(reads("/v1/members")).toBe(2));
    expect(reads("/v1/members/roster")).toBe(2);
    expect(reads("/v1/roles")).toBe(2);
  });

  it("heads the viewer's class with the chapter's own word (#8818)", async () => {
    const client = clientAnswering({
      ...SETS,
      "/v1/members": ROSTER,
      "/v1/members/roster": ROSTER,
      "/v1/groups": [
        {
          id: "g-1",
          name: "Spring 2027",
          kind: "pledge_class",
          member_ids: ["u-1"],
        },
      ],
      "/v1/users/me": { id: "u-1" },
      "/v1/chapters/current": { vocabulary: { class: "Line" } },
    });
    const wrapper = createHookWrapper({
      client,
      chapterId: "chapter-1",
      userId: "u-1",
    });

    const { result } = renderHook(() => useWhoDirectory(), { wrapper });

    await waitFor(() =>
      expect(result.current.followers.map((each) => each.heading)).toEqual([
        "Line",
      ]),
    );
  });

  it("reads nothing about the chapter while it isn't enabled", () => {
    const client = clientAnswering({ "/v1/members/roster": ROSTER, ...SETS });
    const wrapper = createHookWrapper({ client, chapterId: "chapter-1" });

    const { result } = renderHook(() => useWhoDirectory({ enabled: false }), {
      wrapper,
    });

    expect(result.current.people).toBe("loading");
    const paths = client.GET.mock.calls.map(([path]) => path);
    for (const path of [
      "/v1/members",
      "/v1/members/roster",
      "/v1/roles",
      "/v1/role-tiers",
      "/v1/groups",
    ]) {
      expect(paths).not.toContain(path);
    }
  });
});
