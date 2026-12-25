import { describe, expect, it } from "vitest";
import type { ChannelAccessOption } from "./channel-access";
import {
  audiencePartsLine,
  everyoneElseLine,
  fileAccessBody,
  folderAccessBody,
  folderAccessChanged,
  folderAccessState,
  folderAudienceCounts,
  foldersInsideCount,
  rowLevels,
  shownLevel,
  withEveryoneElse,
  withRowLevel,
} from "./resource-access";

const option = (
  kind: "tier" | "role" | "group",
  id: string,
  name: string,
): ChannelAccessOption => ({
  entry: `${kind}:${id}`,
  kind,
  id,
  name,
  color: null,
  tier_id: null,
  user_ids: [],
});

const options = [
  option("tier", "exec", "Exec"),
  option("tier", "actives", "Actives"),
  option("role", "treasurer", "Treasurer"),
  option("role", "president", "President"),
  option("group", "fall", "Fall class"),
];

const rank = { keptTiers: ["tier:exec"], outranking: ["role:president"] };

describe("folderAccessState", () => {
  it("draws one row per tier and role with its level, and no pledge class", () => {
    const state = folderAccessState(
      {
        who_can_see: ["tier:exec", "role:treasurer", "group:fall"],
        can_edit: ["role:treasurer"],
        can_manage: [],
      },
      options,
      rank,
    );
    expect(state.everyoneElse).toBe("none");
    expect(state.rows.map((row) => [row.entry, row.level])).toEqual([
      ["tier:exec", "view"],
      ["tier:actives", "none"],
      ["role:treasurer", "edit"],
      ["role:president", "none"],
    ]);
    expect(state.kept).toEqual(["group:fall"]);
  });

  it("fixes a kept tier at Can view at least, and a row that outranks the member", () => {
    const state = folderAccessState(
      {
        who_can_see: ["tier:exec"],
        can_edit: [],
        can_manage: ["role:president"],
      },
      options,
      rank,
    );
    const exec = state.rows.find((row) => row.entry === "tier:exec")!;
    const president = state.rows.find((row) => row.entry === "role:president")!;
    expect(exec.fixed).not.toBeNull();
    expect(rowLevels(exec, "none")).toEqual(["view", "edit", "manage"]);
    expect(president.locked).toBe(true);
    expect(rowLevels(president, "none")).toEqual(["manage"]);
    // A locked row doesn't change.
    expect(withRowLevel(state, "role:president", "view").rows).toEqual(
      state.rows,
    );
  });
});

describe("saving", () => {
  const open = folderAccessState(
    { who_can_see: null, can_edit: [], can_manage: [] },
    options,
    rank,
  );

  it("sends null while everyone else can view, and the levels' lists", () => {
    const state = withRowLevel(open, "role:treasurer", "edit");
    expect(folderAccessBody(state)).toEqual({
      who_can_see: null,
      can_edit: ["role:treasurer"],
      can_manage: [],
    });
    expect(shownLevel(state.rows[1]!, "view")).toBe("view");
    expect(rowLevels(state.rows[1]!, "view")).not.toContain("none");
  });

  it("keeps everyone who read Can view when Everyone else goes to No access", () => {
    const closed = withEveryoneElse(open, "none");
    expect(folderAccessBody(closed).who_can_see).toEqual([
      "tier:exec",
      "tier:actives",
      "role:treasurer",
      "role:president",
    ]);
    const narrowed = withRowLevel(closed, "tier:actives", "none");
    expect(folderAccessBody(narrowed).who_can_see).not.toContain(
      "tier:actives",
    );
  });

  it("keeps a pledge class on the list it was on", () => {
    const state = folderAccessState(
      {
        who_can_see: ["tier:exec", "group:fall"],
        can_edit: [],
        can_manage: [],
      },
      options,
      rank,
    );
    expect(folderAccessBody(state).who_can_see).toContain("group:fall");
  });

  it("tells a change from the lists as read, ignoring case and order", () => {
    const lists = { who_can_see: null, can_edit: [], can_manage: [] };
    expect(folderAccessChanged(open, lists)).toBe(false);
    expect(folderAccessChanged(withEveryoneElse(open, "none"), lists)).toBe(
      true,
    );
  });
});

describe("rows the member can't see a choice for", () => {
  const everyone = { ...option("role", "everyone", "Everyone"), hidden: true };

  it("draws no row for the hidden Everyone role, so closing a folder closes it", () => {
    const open = folderAccessState(
      { who_can_see: null, can_edit: [], can_manage: [] },
      [option("tier", "actives", "Actives"), everyone],
      { keptTiers: [], outranking: [] },
    );
    expect(open.rows.map((row) => row.entry)).toEqual(["tier:actives"]);
    const closed = withRowLevel(
      withEveryoneElse(open, "none"),
      "tier:actives",
      "none",
    );
    expect(folderAccessBody(closed).who_can_see).toEqual([]);
  });

  it("keeps a hidden role's levels as they were", () => {
    const state = folderAccessState(
      {
        who_can_see: ["role:everyone"],
        can_edit: ["role:everyone"],
        can_manage: [],
      },
      [everyone],
      { keptTiers: [], outranking: [] },
    );
    expect(folderAccessBody(state)).toEqual({
      who_can_see: ["role:everyone"],
      can_edit: ["role:everyone"],
      can_manage: [],
    });
  });

  it("shows a kept tier left off a closed folder's list at Can view", () => {
    const state = folderAccessState(
      { who_can_see: ["tier:exec"], can_edit: [], can_manage: [] },
      options,
      { keptTiers: ["tier:actives"], outranking: [] },
    );
    const actives = state.rows.find((row) => row.entry === "tier:actives")!;
    expect(shownLevel(actives, state.everyoneElse)).toBe("view");
    expect(rowLevels(actives, state.everyoneElse)).toContain("view");
  });
});

describe("foldersInsideCount", () => {
  it("counts the folders named under one", () => {
    expect(
      foldersInsideCount("Rush", [
        { name: "Rush" },
        { name: "Rush / Flyers" },
        { name: "Rush / Flyers / Old" },
        { name: "Rushes" },
      ]),
    ).toBe(2);
  });
});

describe("fileAccessBody", () => {
  it("follows the folder, or keeps the fixed tiers on a list", () => {
    expect(fileAccessBody(null, ["tier:exec"])).toBeNull();
    expect(fileAccessBody(["role:treasurer"], ["tier:exec"])).toEqual([
      "role:treasurer",
      "tier:exec",
    ]);
  });
});

describe("folderAudienceCounts", () => {
  const withUsers = (
    kind: "tier" | "role",
    id: string,
    name: string,
    users: string[],
    hidden = false,
  ): ChannelAccessOption => ({
    ...option(kind, id, name),
    user_ids: users,
    ...(hidden ? { hidden: true } : {}),
  });
  const people = [
    withUsers("tier", "top", "President tier", ["p"]),
    withUsers("role", "actives", "Actives", ["a1", "a2", "p"]),
    withUsers("role", "new", "New members", ["n1", "n2"]),
    withUsers("role", "alumni", "Alumni", ["al1"]),
    withUsers(
      "role",
      "everyone",
      "Everyone",
      ["p", "a1", "a2", "n1", "n2", "al1", "x"],
      true,
    ),
  ];
  const state = (everyoneElse: "view" | "none") =>
    folderAccessState(
      {
        who_can_see:
          everyoneElse === "view" ? null : ["tier:top", "role:actives"],
        can_edit: [],
        can_manage: [],
      },
      people,
      { keptTiers: ["tier:top"], outranking: [] },
    );

  it("counts each person once, and Everyone else by the roles left out", () => {
    const counts = folderAudienceCounts(state("none"), people);
    expect(counts.total).toBe(3);
    expect(counts.everyoneElseCount).toBe(4);
    expect(audiencePartsLine(counts.everyoneElse)).toBe(
      "New members 2 · Alumni 1 · Others 1",
    );
  });

  it("names someone holding two roles left out once", () => {
    const both = people.map((one) =>
      one.entry === "role:alumni" ? { ...one, user_ids: ["al1", "n1"] } : one,
    );
    const counts = folderAudienceCounts(state("none"), both);
    expect(audiencePartsLine(counts.everyoneElse)).toBe(
      "New members 2 · Alumni 1 · Others 1",
    );
    expect(everyoneElseLine(counts)).toBe(
      "New members 2 · Alumni 1 · Others 1",
    );
    expect(
      everyoneElseLine({ total: 7, everyoneElse: [], everyoneElseCount: 0 }),
    ).toBe("Nobody else");
  });

  it("is the whole chapter with Everyone else at Can view", () => {
    expect(folderAudienceCounts(state("view"), people).total).toBe(7);
  });
});
