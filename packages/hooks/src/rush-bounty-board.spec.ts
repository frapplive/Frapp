import { describe, expect, it } from "vitest";
import {
  EMPTY_RUSH_BOUNTY_DRAFT,
  rushBountyBody,
  rushBountyDraftProblem,
  rushBountyFacts,
  rushBountyStep,
  rushOpenClaim,
  rushPointsUnit,
  rushProofProblem,
} from "./rush-bounty-board";
import type { RushBountyClaimRow, RushBountyNotice } from "./use-rush-bounties";

const notice = (over: Partial<RushBountyNotice> = {}): RushBountyNotice => ({
  id: "b-1",
  title: "Work the tabling table",
  details: null,
  points: 80,
  per_member: null,
  seats: null,
  seats_left: null,
  needs_prospect: false,
  ends_on: null,
  open: true,
  taken_down: false,
  mine: 0,
  can_start: true,
  posted_by_name: "Jordan",
  ...over,
});

const claim = (over: Partial<RushBountyClaimRow> = {}): RushBountyClaimRow => ({
  id: "c-1",
  bounty_id: "b-1",
  bounty_title: "Work the tabling table",
  points: 80,
  status: "working",
  member_id: "m-1",
  member_name: "Sam",
  proof_note: null,
  prospect_id: null,
  prospect_name: null,
  turned_in_at: null,
  sent_back_reason: null,
  confirmed_at: null,
  can_decide: false,
  ...over,
});

describe("rushBountyFacts", () => {
  it("says the limits, the places and the last day in one line", () => {
    expect(
      rushBountyFacts(
        notice({ per_member: 3, seats: 3, seats_left: 1, ends_on: "2027-01-02" }),
        "2027-01-01",
      ),
    ).toBe("Up to 3 times · 1 of 3 places left · Last day tomorrow");
  });

  it("says nothing of a bounty with no limits", () => {
    expect(rushBountyFacts(notice(), "2027-01-01")).toBe("");
  });

  it("says when every place is taken", () => {
    expect(rushBountyFacts(notice({ seats: 2, seats_left: 0 }), "2027-01-01")).toBe(
      "Every place taken",
    );
  });
});

describe("rushBountyStep", () => {
  it("takes a place first on a bounty with places", () => {
    expect(rushBountyStep(notice({ seats: 3, seats_left: 2 }), null)).toBe("take");
  });

  it("turns in straight away on one without", () => {
    expect(rushBountyStep(notice(), null)).toBe("turnIn");
  });

  it("turns in a place taken, or one sent back, and waits on one turned in", () => {
    expect(rushBountyStep(notice(), claim())).toBe("turnIn");
    expect(rushBountyStep(notice(), claim({ status: "sent_back" }))).toBe("turnIn");
    expect(rushBountyStep(notice(), claim({ status: "turned_in" }))).toBe("waiting");
  });

  it("offers nothing the viewer can't start", () => {
    expect(rushBountyStep(notice({ can_start: false }), null)).toBeNull();
  });
});

describe("rushOpenClaim", () => {
  it("finds the claim in play and ignores paid ones", () => {
    const mine = [claim({ id: "paid", status: "confirmed" }), claim({ id: "now" })];
    expect(rushOpenClaim(notice(), mine)?.id).toBe("now");
  });
});

describe("the post form", () => {
  it("needs what to do, and points in range", () => {
    expect(rushBountyDraftProblem(EMPTY_RUSH_BOUNTY_DRAFT)).toBe("Say what to do first");
    expect(
      rushBountyDraftProblem({ ...EMPTY_RUSH_BOUNTY_DRAFT, title: "Table", points: "0" }),
    ).toMatch(/^Points go from 1/);
    expect(
      rushBountyDraftProblem({ ...EMPTY_RUSH_BOUNTY_DRAFT, title: "Table", seats: "two" }),
    ).toMatch(/^Pick a number/);
  });

  it("sends blanks as no limit", () => {
    expect(
      rushBountyBody({ ...EMPTY_RUSH_BOUNTY_DRAFT, title: " Table ", seats: "3" }),
    ).toEqual({
      title: "Table",
      details: null,
      points: 100,
      per_member: null,
      seats: 3,
      needs_prospect: false,
      ends_on: null,
    });
  });
});

describe("rushProofProblem", () => {
  it("needs words, and the prospect when the bounty asks for one", () => {
    expect(rushProofProblem("  ", null, false)).toBe("Say what you did first");
    expect(rushProofProblem("Met", null, true)).toBe("Pick the prospect first");
    expect(rushProofProblem("Met", "c-1", true)).toBeNull();
  });
});

describe("rushPointsUnit", () => {
  it("names them in the chapter's own word", () => {
    expect(rushPointsUnit("Intake")).toBe("intake points");
  });
});
