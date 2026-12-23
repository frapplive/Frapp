import { describe, expect, it, vi } from "vitest";
import { ANY_FILTER, filtersOn } from "./filter-rows";
import {
  RUSH_BID_GIVEN,
  RUSH_CLOSED_STAGES,
  RUSH_JOINED,
  RUSH_NO_FILTERS,
  RUSH_NO_OWNER,
  rushFilter,
  rushFilterCount,
  rushFilterRows,
  rushLivePicks,
} from "./rush-filter-rows";

const stages = [
  { key: "new", label: "New", category: "new", position: 0, hidden: false },
  {
    key: "met",
    label: "Met",
    category: "contacted",
    position: 0,
    hidden: false,
  },
  {
    key: "old",
    label: "Old",
    category: "contacted",
    position: 1,
    hidden: true,
  },
  {
    key: "dropped",
    label: "Dropped",
    category: "closed",
    position: 0,
    hidden: false,
  },
] as const;

// Calendar days as strings, so no time zone can move them.
const today = "2026-12-09";

function candidate(over: Record<string, unknown>) {
  return {
    stage: "new",
    owner_id: null,
    owner_name: null,
    tag_ids: [] as string[],
    closed_reason: null,
    bid_state: "none",
    created_at: "2026-12-08T12:00:00.000Z",
    last_contact_on: "2026-12-08",
    follow_up_on: null,
    follow_up_user_id: null,
    ...over,
  } as never;
}

const ann = candidate({
  id: "ann",
  owner_id: "me",
  owner_name: "Me",
  tag_ids: ["t1"],
});
const bo = candidate({
  id: "bo",
  stage: "met",
  owner_id: "u2",
  owner_name: "Zed",
});
const cy = candidate({
  id: "cy",
  stage: "dropped",
  closed_reason: "not_interested",
});
const di = candidate({
  id: "di",
  owner_id: "u3",
  owner_name: "Abe",
  follow_up_on: "2026-12-09",
  follow_up_user_id: "me",
});
const ed = candidate({ id: "ed", stage: "met", bid_state: "accepted" });
const fi = candidate({ id: "fi", stage: "met", bid_state: "extended" });
const all = [ann, bo, cy, di, ed, fi];

const ctx = (byStage: boolean) => ({
  stages: stages as never,
  viewerId: "me",
  staleDays: 30,
  today,
  byStage,
});
const ids = (list: readonly { id?: unknown }[]) => list.map((c) => c.id);

describe("rushFilter", () => {
  it("leaves everyone on the board with nothing picked", () => {
    expect(ids(rushFilter(all, RUSH_NO_FILTERS, ctx(false)))).toEqual(ids(all));
  });

  it("lists prospects still in play until Joined or Closed is picked", () => {
    expect(ids(rushFilter(all, RUSH_NO_FILTERS, ctx(true)))).toEqual([
      "ann",
      "bo",
      "di",
      "fi",
    ]);
    const inStage = (stage: string) =>
      ids(rushFilter(all, { ...RUSH_NO_FILTERS, stage }, ctx(true)));
    expect(inStage(RUSH_CLOSED_STAGES)).toEqual(["cy"]);
    expect(inStage(RUSH_JOINED)).toEqual(["ed"]);
    expect(inStage(RUSH_BID_GIVEN)).toEqual(["fi"]);
    // Their column holds them, not the stage a mark took them from.
    expect(inStage("met")).toEqual(["bo"]);
  });

  it("ignores the stage on the board", () => {
    expect(
      rushFilter(all, { ...RUSH_NO_FILTERS, stage: "met" }, ctx(false)),
    ).toHaveLength(6);
  });

  it("filters by owner, nobody, tag and the viewer's due follow-ups", () => {
    expect(
      ids(rushFilter(all, { ...RUSH_NO_FILTERS, owner: "me" }, ctx(false))),
    ).toEqual(["ann"]);
    expect(
      ids(
        rushFilter(
          all,
          { ...RUSH_NO_FILTERS, owner: RUSH_NO_OWNER },
          ctx(false),
        ),
      ),
    ).toEqual(["cy", "ed", "fi"]);
    expect(
      ids(rushFilter(all, { ...RUSH_NO_FILTERS, tag: "t1" }, ctx(false))),
    ).toEqual(["ann"]);
    expect(
      ids(rushFilter(all, { ...RUSH_NO_FILTERS, followUp: true }, ctx(false))),
    ).toEqual(["di"]);
  });

  it("finds no follow-ups for a viewer the read doesn't know", () => {
    expect(
      rushFilter(
        all,
        { ...RUSH_NO_FILTERS, followUp: true },
        { ...ctx(false), viewerId: null },
      ),
    ).toEqual([]);
  });
});

describe("rushFilterCount", () => {
  it("counts the stage only on the list", () => {
    const picks = { owner: "me", tag: "t1", followUp: true, stage: "met" };
    expect(rushFilterCount(picks, true)).toBe(4);
    expect(rushFilterCount(picks, false)).toBe(3);
    expect(rushFilterCount(RUSH_NO_FILTERS, true)).toBe(0);
  });
});

describe("rushFilterRows", () => {
  const rows = (over: Partial<Parameters<typeof rushFilterRows>[0]> = {}) =>
    rushFilterRows({
      picks: RUSH_NO_FILTERS,
      onChange: () => {},
      candidates: all,
      stages: stages as never,
      tags: [{ id: "t1", label: "Soccer" }],
      viewerId: "me",
      byStage: true,
      ...over,
    });

  it("lists Owner, Tag, Follow-up and Stage in that order", () => {
    expect(rows().map((r) => r.key)).toEqual([
      "owner",
      "tag",
      "follow-up",
      "stage",
    ]);
    expect(rows({ byStage: false }).map((r) => r.key)).toEqual([
      "owner",
      "tag",
      "follow-up",
    ]);
  });

  it("leaves out Tag with no tags and Follow-up with no viewer", () => {
    expect(rows({ tags: [], viewerId: null }).map((r) => r.key)).toEqual([
      "owner",
      "stage",
    ]);
  });

  it("puts You first, then nobody, then owners by name", () => {
    const owner = rows()[0]!;
    expect(owner.options.map((o) => o.label)).toEqual([
      "Anyone",
      "You",
      "No owner",
      "Abe",
      "Zed",
    ]);
  });

  it("counts each open stage and each group, leaving out an empty hidden stage", () => {
    const stage = rows()[3]!;
    expect(stage.options.map((o) => o.label)).toEqual([
      "All open · 4",
      "New · 2",
      "Met · 1",
      "Bid given · 1",
      "Joined · 1",
      "Closed · 1",
    ]);
    expect(
      stage.options.find((o) => o.value === RUSH_CLOSED_STAGES)?.short,
    ).toBe("Closed");
  });

  it("offers Bid given and Joined only while they hold anyone, or are picked", () => {
    const labels = (stage: string | null) =>
      rows({
        candidates: [ann],
        picks: { ...RUSH_NO_FILTERS, stage },
      })[3]!.options.map((o) => o.label);
    expect(labels(null)).toEqual([
      "All open · 1",
      "New · 1",
      "Met · 0",
      "Closed · 0",
    ]);
    expect(labels(RUSH_JOINED)).toContain("Joined · 0");
  });

  it("writes each row back into the picks", () => {
    const onChange = vi.fn();
    const [owner, tag, followUp, stage] = rows({ onChange });
    owner!.onChange("u2");
    expect(onChange).toHaveBeenLastCalledWith({ owner: "u2" });
    tag!.onChange("t1");
    expect(onChange).toHaveBeenLastCalledWith({ tag: "t1" });
    followUp!.onChange("due");
    expect(onChange).toHaveBeenLastCalledWith({ followUp: true });
    stage!.onChange(ANY_FILTER);
    expect(onChange).toHaveBeenLastCalledWith({ stage: null });
  });

  it("counts as on only what is picked", () => {
    expect(filtersOn(rows())).toHaveLength(0);
    expect(
      filtersOn(
        rows({ picks: { ...RUSH_NO_FILTERS, followUp: true, owner: "me" } }),
      ),
    ).toHaveLength(2);
  });
});

describe("rushLivePicks", () => {
  const context = {
    candidates: [{ owner_id: "u2" }, { owner_id: null }],
    tags: [{ id: "t1" }],
    viewerId: "me",
  };

  it("keeps picks the read still holds", () => {
    const picks = { ...RUSH_NO_FILTERS, tag: "t1", owner: "u2" };
    expect(rushLivePicks(picks, context)).toBe(picks);
    const mine = { ...RUSH_NO_FILTERS, owner: "me" };
    expect(rushLivePicks(mine, context)).toBe(mine);
    const nobody = { ...RUSH_NO_FILTERS, owner: RUSH_NO_OWNER };
    expect(rushLivePicks(nobody, context)).toBe(nobody);
  });

  it("drops a deleted tag and an owner who owns nobody now", () => {
    expect(
      rushLivePicks(
        { ...RUSH_NO_FILTERS, tag: "gone", owner: "u9", followUp: true },
        context,
      ),
    ).toEqual({ ...RUSH_NO_FILTERS, followUp: true });
  });
});
