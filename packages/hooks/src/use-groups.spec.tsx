import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { CLASS_MENTION_COPY } from "@repo/validation";
import {
  classMentionLists,
  pledgeClassGroup,
  useChapterMajors,
  useGroups,
  useSetGroupMentionable,
} from "./use-groups";
import { createHookWrapper, createTestQueryClient } from "./test-utils";

const group = (
  id: string,
  name: string,
  kind: string,
  member_ids: string[],
) => ({ id, name, kind, member_ids });

describe("useChapterMajors (#5778)", () => {
  it("offers the majors someone has, and no other kind of group", async () => {
    const GET = vi.fn().mockResolvedValue({
      data: [
        group("g-1", "Third floor", "manual", ["u1"]),
        group("g-2", "Alpha", "pledge_class", ["u1"]),
        group("g-3", "Class of 2027", "class_year", ["u1"]),
        group("g-4", "Mechanical Engineering", "major", ["u1", "u2"]),
        group("g-5", "Industrial Systems", "major", []),
        group("g-6", "Music", "major", ["u3"]),
      ],
      error: null,
    });
    const { result } = renderHook(() => useChapterMajors(), {
      wrapper: createHookWrapper({
        queryClient: createTestQueryClient(),
        client: { GET },
        chapterId: "chapter-abc",
      }),
    });

    await waitFor(() =>
      expect(result.current).toEqual(["Mechanical Engineering", "Music"]),
    );
    expect(GET).toHaveBeenCalledWith("/v1/groups", expect.anything());
  });

  it("reads nothing while disabled", () => {
    const GET = vi.fn();
    const { result } = renderHook(() => useChapterMajors({ enabled: false }), {
      wrapper: createHookWrapper({
        queryClient: createTestQueryClient(),
        client: { GET },
        chapterId: "chapter-abc",
      }),
    });
    expect(result.current).toEqual([]);
    expect(GET).not.toHaveBeenCalled();
  });
});

describe("useGroups without manual groups (#6290)", () => {
  const data = [
    group("g-1", "Third floor", "manual", ["u1"]),
    group("g-2", "Alpha", "pledge_class", ["u1"]),
    group("g-3", "Music", "major", ["u3"]),
  ];

  function render() {
    const GET = vi.fn().mockResolvedValue({ data, error: null });
    return renderHook(() => useGroups(), {
      wrapper: createHookWrapper({
        queryClient: createTestQueryClient(),
        client: { GET },
        chapterId: "chapter-abc",
      }),
    });
  }

  it("leaves out a group an older API still serves as made by hand", async () => {
    const { result } = render();
    await waitFor(() =>
      expect(result.current.data?.map((g) => g.id)).toEqual(["g-2", "g-3"]),
    );
  });
});

function kindGroup(
  id: string,
  kind: "pledge_class" | "class_year" | "major",
  members: string[] = ["u1"],
  pledgeClassId: string | null = null,
) {
  return {
    id,
    kind,
    member_ids: members,
    pledge_class_id: pledgeClassId,
  };
}

describe("useSetGroupMentionable (#6317)", () => {
  it("patches the group's mentionable alone, then re-reads the chapter's roles, groups and mention list", async () => {
    const saved = { id: "g1", mentionable: false };
    const PATCH = vi.fn(async () => ({ data: saved }));
    const queryClient = createTestQueryClient();
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");
    const wrapper = createHookWrapper({
      client: { PATCH },
      queryClient,
      chapterId: "ch-1",
    });
    const { result } = renderHook(() => useSetGroupMentionable(), { wrapper });

    let answer: unknown;
    await act(async () => {
      answer = await result.current.mutateAsync({
        id: "g1",
        mentionable: false,
      });
    });

    expect(answer).toEqual(saved);
    expect(PATCH).toHaveBeenCalledWith("/v1/groups/{id}", {
      params: { path: { id: "g1" } },
      body: { mentionable: false },
    });
    // `["roles", chapterId]` covers `["roles", chapterId, "groups"]` and the
    // mention list, so the switch never flips back for a frame.
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["roles", "ch-1"] });
  });

  it("throws the API's error and re-reads nothing", async () => {
    const PATCH = vi.fn(async () => ({ error: { message: "nope" } }));
    const queryClient = createTestQueryClient();
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");
    const wrapper = createHookWrapper({
      client: { PATCH },
      queryClient,
      chapterId: "ch-1",
    });
    const { result } = renderHook(() => useSetGroupMentionable(), { wrapper });

    await act(async () => {
      await expect(
        result.current.mutateAsync({ id: "g1", mentionable: true }),
      ).rejects.toEqual({ message: "nope" });
    });
    expect(invalidate).not.toHaveBeenCalled();
  });
});

describe("pledgeClassGroup and classMentionLists (#6317)", () => {
  const groups = [
    kindGroup("gp", "pledge_class", ["u1"], "pc-1"),
    kindGroup("ge", "pledge_class", [], "pc-2"),
    kindGroup("gy", "class_year"),
    kindGroup("gm", "major"),
    kindGroup("gx", "major", []),
  ];

  it("finds a pledge class's own group, while someone is in it", () => {
    expect(pledgeClassGroup(groups, "pc-1")?.id).toBe("gp");
    expect(pledgeClassGroup(groups, "pc-2")).toBeUndefined();
    expect(pledgeClassGroup(undefined, "pc-1")).toBeUndefined();
  });

  it("lists class years then majors with someone in them, leaving out an empty list", () => {
    expect(
      classMentionLists(groups).map((list) => [
        list.key,
        list.heading,
        list.groups.map((g) => g.id),
      ]),
    ).toEqual([
      ["class-years", CLASS_MENTION_COPY.classYearsHeading, ["gy"]],
      ["majors", CLASS_MENTION_COPY.majorsHeading, ["gm"]],
    ]);
    expect(
      classMentionLists([kindGroup("gm", "major")]).map((l) => l.key),
    ).toEqual(["majors"]);
    expect(classMentionLists(null)).toEqual([]);
  });
});
