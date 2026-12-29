import { renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  chapterInviteDay,
  type CouncilChapterInvite,
  type DirectoryChapter,
  inviteOptionGroups,
  invitedChapters,
  useInviteOptions,
  useWaitingCouncilInvites,
} from "./council-chapter-invites";
import { createHookWrapper, createTestQueryClient } from "./test-utils";
import type {
  CouncilChapterRow,
  InviteCandidate,
} from "./use-council-chapters";

/** Inviting a chapter that isn't on Frapp yet (#9071). */
const SCHOOL = "Rensselaer Polytechnic Institute";
const candidate = (
  name: string,
  offered: boolean,
  org_archetype = "ifc",
): InviteCandidate => ({
  chapter: {
    id: name,
    name,
    org_archetype,
    university: SCHOOL,
    mark_text: null,
    color: "#3E7BD6",
  },
  offered,
});
const listed = (name: string): DirectoryChapter => ({
  directory_id: `dir-${name}`,
  name,
  org_archetype: "ifc",
  university: SCHOOL,
  mark_text: null,
  color: "#3E7BD6",
});

const shown = (groups: ReturnType<typeof inviteOptionGroups>) =>
  groups.map((group) => [
    group.heading,
    group.items.map((item) => item.chapter.name),
  ]);

describe("inviteOptionGroups", () => {
  const here = [
    candidate("Delta Rho", false, "npc"),
    candidate("Alpha Kappa", true),
  ];
  const directory = [listed("Delta Phi")];

  it("lists the suggested, then the school's others, then those not on Frapp", () => {
    expect(shown(inviteOptionGroups(here, directory, ""))).toEqual([
      ["Suggested", ["Alpha Kappa"]],
      ["Other chapters at your school", ["Delta Rho"]],
      ["Not on Frapp yet", ["Delta Phi"]],
    ]);
  });

  it("finds a chapter by its name or its listing line, in every group", () => {
    expect(shown(inviteOptionGroups(here, directory, "delta"))).toEqual([
      ["Other chapters at your school", ["Delta Rho"]],
      ["Not on Frapp yet", ["Delta Phi"]],
    ]);
    expect(
      inviteOptionGroups(here, directory, "Rensselaer").flatMap(
        (group) => group.items,
      ),
    ).toHaveLength(3);
  });
});

describe("useInviteOptions", () => {
  const answers: Record<string, () => unknown> = {};
  const client = { GET: vi.fn(async (path: string) => answers[path]!()) };
  const HERE = "/v1/council/chapters/candidates";
  const LISTED = "/v1/council/chapters/invites/candidates";
  const options = (open = true) =>
    renderHook(() => useInviteOptions(open, ""), {
      wrapper: createHookWrapper({
        client,
        queryClient: createTestQueryClient(),
        chapterId: "council-1",
      }),
    });
  beforeEach(() => {
    client.GET.mockClear();
    answers[HERE] = () => ({ data: [candidate("Alpha Kappa", true)] });
    answers[LISTED] = () => ({ data: [listed("Delta Phi")] });
  });

  it("reads nothing until it is opened", () => {
    options(false);
    expect(client.GET).not.toHaveBeenCalled();
  });

  it("holds both lists until both are read", async () => {
    const { result } = options();
    expect(result.current).toEqual({
      status: "Loading chapters",
      groups: [],
      missing: null,
    });
    await waitFor(() => expect(result.current.status).toBeNull());
    expect(result.current.groups).toHaveLength(2);
    expect(result.current.missing).toBeNull();
  });

  it("stands on one when the other can't be read, and says some are missing", async () => {
    answers[LISTED] = () => ({ error: { status: 500 } });
    const { result } = options();
    await waitFor(() => expect(result.current.groups).toHaveLength(1));
    expect(result.current.status).toBeNull();
    expect(result.current.missing).toBe("Some chapters didn't load.");
  });

  it("says a failed read, and nobody to invite, as different things", async () => {
    answers[HERE] = () => ({ data: [] });
    answers[LISTED] = () => ({ data: [] });
    const none = options();
    await waitFor(() =>
      expect(none.result.current.status).not.toBe("Loading chapters"),
    );
    answers[LISTED] = () => ({ error: { status: 500 } });
    const failed = options();
    await waitFor(() =>
      expect(failed.result.current.status).not.toBe("Loading chapters"),
    );
    expect(failed.result.current.status).not.toBe(none.result.current.status);
  });
});

describe("the Invited section", () => {
  it("has both kinds in one list, the newest first", () => {
    const link = (id: string, created_at: string) =>
      ({ link: { id, created_at } }) as CouncilChapterRow;
    const invite = (id: string, created_at: string) =>
      ({ id, created_at }) as CouncilChapterInvite;
    expect(
      invitedChapters(
        [link("a", "2026-12-20T12:00:00"), link("b", "2026-12-24T12:00:00")],
        [invite("c", "2026-12-22T12:00:00Z")],
      ).map((row) => `${row.kind} ${row.id}`),
    ).toEqual(["link b", "email c", "link a"]);
  });

  it("says the day it went out", () => {
    expect(
      chapterInviteDay(
        { created_at: "2026-12-22T17:00:00Z" },
        new Date("2026-12-24T17:00:00Z"),
      ),
    ).toBe("Invited December 22");
  });
});

describe("useWaitingCouncilInvites", () => {
  it("asks for the account's own, and nothing for nobody", async () => {
    const client = { GET: vi.fn(async () => ({ data: [{ id: "ci-1" }] })) };
    const { result, rerender } = renderHook(
      ({ userId }: { userId: string | null }) =>
        useWaitingCouncilInvites(userId),
      {
        initialProps: { userId: null as string | null },
        wrapper: createHookWrapper({
          client,
          queryClient: createTestQueryClient(),
        }),
      },
    );
    expect(client.GET).not.toHaveBeenCalled();
    rerender({ userId: "u-casey" });
    await waitFor(() => expect(result.current.data).toEqual([{ id: "ci-1" }]));
  });
});
