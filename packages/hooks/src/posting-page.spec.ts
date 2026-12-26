import { describe, expect, it, vi } from "vitest";
import {
  NO_BASE_ROLE_ENTRY,
  NO_BASE_ROLE_LABEL,
  openTaskWhoEdit,
  taskWhoChapter,
} from "@repo/validation";
import type { WhoChoice } from "./event-who-choices";
import type { OpenTask } from "./use-open-tasks";
import {
  POSTING_PAGE_WORDS,
  postingPageOf,
  postingWhoKeep,
  postingWhoPicked,
  postingWhoToggle,
} from "./posting-page";

/** A posting's page in the new look (#7840), apart from either app. */
const NOW = new Date(2026, 11, 16, 9, 0);

const posting = (over: Partial<OpenTask> = {}): OpenTask =>
  ({
    id: "open-1",
    title: "Stock the pantry",
    description: null,
    due_date: "2026-12-18",
    due_at: null,
    point_reward: 5,
    proof_kind: "photo",
    subtask_titles: [],
    scope: "chapter",
    scope_id: null,
    scope_name: null,
    scope_user_ids: null,
    status: "open",
    meeting_id: null,
    eligible_count: 12,
    viewer_can_claim: true,
    ...over,
  }) as OpenTask;

const read = (data: OpenTask[] | undefined, over = {}) => ({
  data,
  isError: false,
  error: null,
  isFetching: false,
  refetch: vi.fn(),
  ...over,
});

const parts = {
  canManage: true,
  nameOf: (id: string) => (id === "u1" ? "Sam Lee" : "Alex Kim"),
  meeting: null,
  now: NOW,
};

describe("postingPageOf", () => {
  it("waits for the list, then says it failed with a retry", () => {
    expect(postingPageOf(read(undefined), "open-1", parts)).toEqual({
      status: "loading",
    });
    const failed = read(undefined, { isError: true, error: new Error("x") });
    const page = postingPageOf(failed, "open-1", parts);
    expect(page.status).toBe("error");
    if (page.status === "error") page.retry();
    expect(failed.refetch).toHaveBeenCalled();
  });

  it("says a posting claimed or taken down is gone", () => {
    expect(postingPageOf(read([]), "open-1", parts).status).toBe("gone");
    expect(
      postingPageOf(read([posting({ status: "claimed" })]), "open-1", parts)
        .status,
    ).toBe("gone");
  });

  it("reads who may claim it, how many, where it came from, its facts", () => {
    const page = postingPageOf(
      read([
        posting({ scope: "role", scope_id: "r1", scope_name: "Philanthropy" }),
      ]),
      "open-1",
      { ...parts, meeting: "Chapter" },
    );
    expect(page).toMatchObject({
      status: "ready",
      who: "Someone in Philanthropy",
      meta: `Someone in Philanthropy · ${POSTING_PAGE_WORDS.canClaim(12)} · From Chapter`,
      canManage: true,
      canClaim: true,
      dueUrgent: false,
    });
    if (page.status !== "ready") return;
    expect(page.labels.map(({ word }) => word)).toEqual([
      "Photo needed",
      "5 points",
    ]);
  });

  it("names whom the posting adds to the chapter (#8816)", () => {
    const page = postingPageOf(
      read([
        posting({
          also_role_ids: ["alumni", "gone"],
          also_no_base_role: true,
        }),
      ]),
      "open-1",
      {
        ...parts,
        roleNameOf: (id) => (id === "alumni" ? "Alumni" : null),
      },
    );
    expect(page).toMatchObject({
      who: `Anyone in the chapter, Alumni, ${NO_BASE_ROLE_LABEL}`,
    });
  });

  it("marks a posting past its due day urgent", () => {
    const page = postingPageOf(
      read([posting({ due_date: "2026-12-10" })]),
      "open-1",
      parts,
    );
    expect(page).toMatchObject({ status: "ready", dueUrgent: true });
  });
});

describe("the Who can claim finder", () => {
  const role: WhoChoice = { kind: "role", id: "r1", name: "Philanthropy" };
  const tier: WhoChoice = { kind: "role", id: "tier:t1", name: "Officers" };
  const sam: WhoChoice = { kind: "person", id: "u1", name: "Sam Lee" };
  const alex: WhoChoice = { kind: "person", id: "u2", name: "Alex Kim" };
  const chapter = { kind: "someone", target: { kind: "chapter" } } as const;

  it("ticks the posting's role, tier or people", () => {
    const toRole = postingWhoToggle(chapter, role, true);
    expect(postingWhoPicked(toRole, role)).toBe(true);
    expect(postingWhoPicked(toRole, tier)).toBe(false);
    const toTier = postingWhoToggle(chapter, tier, true);
    expect(toTier).toEqual({
      kind: "someone",
      target: { kind: "tier", id: "t1" },
    });
    expect(postingWhoPicked(toTier, tier)).toBe(true);
    const toPeople = postingWhoToggle(
      postingWhoToggle(chapter, sam, true),
      alex,
      true,
    );
    expect(postingWhoPicked(toPeople, sam)).toBe(true);
    expect(postingWhoPicked(toPeople, alex)).toBe(true);
    expect(postingWhoPicked(toPeople, role)).toBe(false);
  });

  it("replaces one kind with the other, and nothing left is the chapter", () => {
    const toPeople = postingWhoToggle(chapter, sam, true);
    expect(postingWhoToggle(toPeople, role, true)).toEqual({
      kind: "someone",
      target: { kind: "role", id: "r1" },
    });
    expect(postingWhoToggle(toPeople, sam, false)).toEqual(chapter);
    expect(
      postingWhoToggle(
        { kind: "someone", target: { kind: "role", id: "r1" } },
        role,
        false,
      ),
    ).toEqual(chapter);
  });

  it("goes back to the chapter with whom the posting adds to it (#8816)", () => {
    const withAlumni = { kind: "chapter", alsoRoleIds: ["alumni"] } as const;
    const target = { ...withAlumni, alsoRoleIds: ["alumni"] };
    const was = { kind: "someone", target } as const;
    const toRole = postingWhoToggle(was, role, true, target);
    expect(postingWhoToggle(toRole, role, false, target)).toEqual(was);
    const toSam = postingWhoToggle(was, sam, true, target);
    expect(postingWhoToggle(toSam, sam, false, target)).toEqual(was);
  });

  it("ticks whom the posting adds to the chapter, and lets them go (#8816)", () => {
    const alumni: WhoChoice = { kind: "role", id: "alumni", name: "Alumni" };
    const none: WhoChoice = {
      kind: "role",
      id: NO_BASE_ROLE_ENTRY,
      name: NO_BASE_ROLE_LABEL,
    };
    const open = posting({
      also_role_ids: ["alumni"],
      also_no_base_role: true,
    });
    const target = taskWhoChapter(["alumni", NO_BASE_ROLE_ENTRY]);
    const was = { kind: "someone", target } as const;
    expect(postingWhoKeep(was).sets).toContainEqual({
      kind: "role",
      id: "alumni",
    });
    expect(postingWhoPicked(was, alumni)).toBe(true);
    expect(postingWhoPicked(was, none)).toBe(true);
    expect(postingWhoPicked(was, role)).toBe(false);

    const without = postingWhoToggle(was, alumni, false, target);
    expect(postingWhoPicked(without, alumni)).toBe(false);
    expect(openTaskWhoEdit(open, without)).toEqual({
      kind: "scope",
      claimScope: { also_no_base_role: true },
    });
    expect(
      openTaskWhoEdit(open, postingWhoToggle(without, none, false, target)),
    ).toEqual({ kind: "scope", claimScope: {} });
    // Ticked again before Done, nothing changed.
    expect(
      openTaskWhoEdit(open, postingWhoToggle(without, alumni, true, target)),
    ).toBeNull();
    // No base role is no set of its own: from a role, it is the chapter's.
    const toRole = postingWhoToggle(was, role, true, target);
    expect(postingWhoToggle(toRole, none, true, target)).toEqual(was);
    expect(postingWhoToggle(toRole, alumni, true, target)).toEqual({
      kind: "someone",
      target: { kind: "role", id: "alumni" },
    });
  });

  it("saves as today's panel does: a scope, or one person handed it", () => {
    const open = posting();
    const people = postingWhoToggle(
      postingWhoToggle(chapter, sam, true),
      alex,
      true,
    );
    expect(openTaskWhoEdit(open, people)).toEqual({
      kind: "scope",
      claimScope: { user_ids: ["u1", "u2"] },
    });
    expect(openTaskWhoEdit(open, postingWhoToggle(chapter, sam, true))).toEqual(
      {
        kind: "assign",
        userId: "u1",
      },
    );
    expect(openTaskWhoEdit(open, chapter)).toBeNull();
  });
});
