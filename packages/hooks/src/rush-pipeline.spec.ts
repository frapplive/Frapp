import { RUSH_CLOSED_REASON_LABELS } from "@repo/validation";
import { describe, expect, it } from "vitest";
import {
  rushAppliedTags,
  rushBoardColumns,
  rushCandidatesByColumn,
  rushClosedReasonLabel,
  rushJoinedByInvite,
  rushOpenColumns,
  rushPipelineAccess,
  rushPlacedByBid,
  rushProspectCounts,
  rushRatingSummary,
  rushStageLabel,
  rushStanding,
  rushStandingLabel,
  type RushCandidateLike,
  type RushStageView,
} from "./rush-pipeline";

const stage = (
  key: string,
  category: RushStageView["category"],
  position: number,
  hidden = false,
  label = key,
): RushStageView => ({
  id: `id-${key}`,
  key,
  label,
  category,
  position,
  hidden,
});

const prospect = (
  id: string,
  stageKey: string,
  createdAt: string,
): RushCandidateLike => ({ id, stage: stageKey, created_at: createdAt });

const STAGES = [
  stage("new", "new", 0, false, "New"),
  stage("contacted", "contacted", 1, false, "Contacted"),
  stage("met", "met", 2, true, "Met"),
  stage("closed", "closed", 3, false, "Closed"),
  stage("s_passed", "closed", 4, false, "Passed"),
];

describe("rushPipelineAccess (#5924)", () => {
  const none = {
    view: false,
    add: false,
    move: false,
    writeNotes: false,
    readNotes: false,
    rate: false,
    bid: false,
    runVote: false,
    invite: false,
    viewResults: false,
    manage: false,
    bounties: false,
    runBounties: false,
  };

  it.each([null, undefined, []])(
    "allows nothing before the permissions are read (%s)",
    (permissions) => {
      expect(rushPipelineAccess(permissions)).toEqual(none);
    },
  );

  it("allows everything for the wildcard", () => {
    const access = rushPipelineAccess(["*"]);
    expect(Object.values(access).every(Boolean)).toBe(true);
  });

  it("allows nothing without members:view, whatever rush keys are held", () => {
    expect(
      rushPipelineAccess([
        "rush:view",
        "rush:add",
        "rush:notes",
        "rush:read_notes",
        "rush:vote",
        "rush:bid",
        "rush:run_vote",
        "members:invite",
        "rush:view_results",
        "rush:manage",
      ]),
    ).toEqual(none);
  });

  it("maps each key to its control once the page is viewable", () => {
    expect(
      rushPipelineAccess([
        "members:view",
        "rush:view",
        "rush:add",
        "rush:read_notes",
        "rush:bid",
        "rush:run_vote",
        "members:invite",
      ]),
    ).toEqual({
      ...none,
      view: true,
      add: true,
      move: true,
      readNotes: true,
      bid: true,
      runVote: true,
      invite: true,
      bounties: true,
    });
  });

  it("opens the bounty board to whoever runs it, even without rush:add", () => {
    expect(
      rushPipelineAccess(["members:view", "rush:view", "rush:bounties"]),
    ).toEqual({ ...none, view: true, bounties: true, runBounties: true });
  });
});

/** A prospect with a mark, or none. */
const marked = (
  id: string,
  stageKey: string,
  bid_state: RushCandidateLike["bid_state"],
): RushCandidateLike => ({
  ...prospect(id, stageKey, `2026-11-0${id.slice(-1)}T00:00:00Z`),
  bid_state,
});

describe("rushStanding", () => {
  it.each([
    ["new", "none", "open"],
    ["new", "extended", "given"],
    ["new", "accepted", "joined"],
    // Said no, then reopened.
    ["new", "declined", "open"],
    ["closed", "none", "closed"],
    ["closed", "declined", "closed"],
    // Closing someone given a bid takes them off the board.
    ["closed", "extended", "closed"],
    // Someone who joined is never closed, whatever stage they were in.
    ["closed", "accepted", "joined"],
  ] as const)("stage %s, bid %s: %s", (key, bid, standing) => {
    expect(rushStanding(marked("p1", key, bid), STAGES)).toBe(standing);
  });

  it("names the place in the board's words", () => {
    const label = (key: string, bid: RushCandidateLike["bid_state"]) =>
      rushStandingLabel(STAGES, marked("p1", key, bid));
    expect(label("new", "extended")).toBe("Bid given");
    expect(label("s_passed", "accepted")).toBe("Joined");
    expect(label("contacted", "none")).toBe("Contacted");
    expect(label("closed", "declined")).toBe("Closed · Said no to a bid");
  });
});

describe("the marks on the board", () => {
  it("adds Bid given and Joined before Closed while anyone is in them", () => {
    const candidates = [
      marked("p1", "new", "extended"),
      marked("p2", "contacted", "none"),
      marked("p3", "s_passed", "accepted"),
      marked("p4", "closed", "declined"),
    ];
    const columns = rushBoardColumns(STAGES, candidates);
    expect(columns.map((c) => [c.kind, c.label])).toEqual([
      ["stage", "New"],
      ["stage", "Contacted"],
      ["given", "Bid given"],
      ["joined", "Joined"],
      ["closed", "Closed"],
    ]);
    const by = rushCandidatesByColumn(columns, candidates);
    expect(
      columns.map((column) => by.get(column.id)?.map((c) => c.id)),
    ).toEqual([[], ["p2"], ["p1"], ["p3"], ["p4"]]);
  });

  it("draws only prospects still in play on web's board and in the funnel", () => {
    const columns = rushBoardColumns(STAGES, [
      marked("p1", "new", "extended"),
      marked("p2", "new", "accepted"),
    ]);
    expect(rushOpenColumns(columns).map((c) => c.label)).toEqual([
      "New",
      "Contacted",
      "Bid given",
    ]);
  });

  it("keeps no column for a hidden stage a mark has emptied", () => {
    const columns = rushBoardColumns(STAGES, [marked("p1", "met", "extended")]);
    expect(columns.map((c) => c.label)).not.toContain("Met");
  });

  it("holds the card of someone a mark placed", () => {
    expect(rushPlacedByBid(marked("p1", "new", "extended"))).toBe(true);
    expect(rushPlacedByBid(marked("p1", "new", "accepted"))).toBe(true);
    expect(rushPlacedByBid(marked("p1", "new", "declined"))).toBe(false);
  });

  it("counts a bid given as open, and joined apart from closed", () => {
    expect(
      rushProspectCounts(STAGES, [
        marked("p1", "contacted", "none"),
        marked("p2", "contacted", "extended"),
        marked("p3", "contacted", "accepted"),
        marked("p4", "closed", "accepted"),
        marked("p5", "s_passed", "none"),
      ]),
    ).toEqual({ open: 2, joined: 2, closed: 1 });
  });
});

describe("rushClosedReasonLabel", () => {
  it("says a no in place of the reason it closed them with", () => {
    expect(
      rushClosedReasonLabel({
        closed_reason: "not_interested",
        bid_state: "declined",
      }),
    ).toBe("Said no to a bid");
  });

  it("keeps a reason given since, and one with no bid behind it", () => {
    expect(
      rushClosedReasonLabel({
        closed_reason: "withdrew",
        bid_state: "declined",
      }),
    ).toBe(RUSH_CLOSED_REASON_LABELS.withdrew);
    expect(
      rushClosedReasonLabel({
        closed_reason: "not_interested",
        bid_state: "none",
      }),
    ).toBe(RUSH_CLOSED_REASON_LABELS.not_interested);
    expect(rushClosedReasonLabel({ closed_reason: null })).toBeNull();
  });
});

describe("rushJoinedByInvite", () => {
  it("takes the join's own mark and a linked account", () => {
    expect(rushJoinedByInvite({ bid_answered_via: "pnm", user_id: "u1" })).toBe(
      true,
    );
    expect(
      rushJoinedByInvite({ bid_answered_via: "member", user_id: "u1" }),
    ).toBe(false);
    // An answer by email, from before anyone joined on Frapp.
    expect(rushJoinedByInvite({ bid_answered_via: "pnm", user_id: null })).toBe(
      false,
    );
  });
});

describe("rushBoardColumns", () => {
  it("folds every Closed stage into one column at the end", () => {
    const columns = rushBoardColumns(STAGES, []);
    expect(columns.map((c) => c.id)).toEqual(["new", "contacted", "closed"]);
    const closed = columns[columns.length - 1];
    expect(closed).toMatchObject({ label: "Closed", kind: "closed" });
    expect(closed?.stages.map((s) => s.key)).toEqual(["closed", "s_passed"]);
  });

  it("leaves out a hidden stage nobody is in", () => {
    expect(rushBoardColumns(STAGES, []).map((c) => c.id)).not.toContain("met");
  });

  it("keeps a hidden stage's column while a prospect is in it", () => {
    const columns = rushBoardColumns(STAGES, [
      prospect("p1", "met", "2026-01-01T00:00:00.000Z"),
    ]);
    expect(columns.map((c) => c.id)).toEqual([
      "new",
      "contacted",
      "met",
      "closed",
    ]);
  });

  it("has no Closed column when every Closed stage is hidden and empty", () => {
    const stages = STAGES.map((s) =>
      s.category === "closed" ? { ...s, hidden: true } : s,
    );
    expect(rushBoardColumns(stages, []).map((c) => c.id)).toEqual([
      "new",
      "contacted",
    ]);
  });
});

describe("rushCandidatesByColumn", () => {
  const columns = rushBoardColumns(STAGES, []);

  it("puts each prospect in its column, newest first", () => {
    const byColumn = rushCandidatesByColumn(columns, [
      prospect("old", "new", "2026-01-01T00:00:00.000Z"),
      prospect("newer", "new", "2026-03-01T00:00:00.000Z"),
      prospect("passed", "s_passed", "2026-02-01T00:00:00.000Z"),
      prospect("closed", "closed", "2026-04-01T00:00:00.000Z"),
    ]);
    expect(byColumn.get("new")?.map((c) => c.id)).toEqual(["newer", "old"]);
    expect(byColumn.get("contacted")).toEqual([]);
    expect(byColumn.get("closed")?.map((c) => c.id)).toEqual([
      "closed",
      "passed",
    ]);
  });

  it("puts a prospect in an unknown stage in the first column", () => {
    const byColumn = rushCandidatesByColumn(columns, [
      prospect("lost", "s_gone", "2026-01-01T00:00:00.000Z"),
    ]);
    expect(byColumn.get("new")?.map((c) => c.id)).toEqual(["lost"]);
  });
});

describe("rushStageLabel", () => {
  it("appends the reason for a Closed stage", () => {
    expect(
      rushStageLabel(STAGES, {
        stage: "s_passed",
        closed_reason: "chapter_passed",
      }),
    ).toBe("Passed · Chapter passed");
  });

  it("is the bare label for a working stage", () => {
    expect(rushStageLabel(STAGES, { stage: "contacted" })).toBe("Contacted");
  });

  it("says someone closed after a no said no, in place of its reason", () => {
    expect(
      rushStageLabel(STAGES, {
        stage: "closed",
        closed_reason: "not_interested",
        bid_state: "declined",
      }),
    ).toBe("Closed · Said no to a bid");
  });

  it("says so for a stage the chapter doesn't have", () => {
    expect(rushStageLabel(STAGES, { stage: "s_gone" })).toBe("Unknown stage");
  });
});

describe("rushRatingSummary", () => {
  it("is null when results are left out", () => {
    expect(rushRatingSummary({})).toBeNull();
  });

  it("says no ratings yet at zero", () => {
    expect(
      rushRatingSummary({ rating_average: null, rating_count: 0 }),
    ).toEqual({
      average: null,
      from: "No ratings yet",
    });
  });

  it("is singular for one rating", () => {
    expect(rushRatingSummary({ rating_average: 4, rating_count: 1 })).toEqual({
      average: "4",
      from: "from 1 rating",
    });
  });

  it("rounds the average and pluralises", () => {
    expect(
      rushRatingSummary({ rating_average: 3.66, rating_count: 6 }),
    ).toEqual({
      average: "3.7",
      from: "from 6 ratings",
    });
  });
});

describe("a row's tags", () => {
  const tags = ["t1", "t2", "t3"].map((id, index) => ({
    id,
    chapter_id: "c",
    label: `Tag ${index + 1}`,
    created_at: "",
  }));

  it("names them in the chapter's order and skips an unknown id", () => {
    expect(
      rushAppliedTags(["t3", "gone", "t1"], tags).map((t) => t.label),
    ).toEqual(["Tag 1", "Tag 3"]);
  });
});
