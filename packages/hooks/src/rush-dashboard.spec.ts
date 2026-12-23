import { describe, expect, it } from "vitest";
import { rushDashboard, rushSummaryStats } from "./rush-dashboard";
import {
  rushBoardColumns,
  rushCandidatesByColumn,
  rushOpenColumns,
  type RushStageView,
} from "./rush-pipeline";
import type { RushPipelineCandidate } from "./use-rush-pipeline";

const stage = (
  key: string,
  category: RushStageView["category"],
  position: number,
  hidden = false,
): RushStageView => ({
  id: `id-${key}`,
  key,
  label: key.toUpperCase(),
  category,
  position,
  hidden,
});

const STAGES = [
  stage("new", "new", 0),
  stage("met", "met", 1),
  stage("old", "engaged", 2, true),
  stage("closed", "closed", 3),
  stage("passed", "closed", 4),
];

const TODAY = "2026-11-24";

const prospect = (
  id: string,
  over: Partial<RushPipelineCandidate> = {},
): RushPipelineCandidate =>
  ({
    id,
    display_name: id,
    user_id: null,
    stage: "new",
    closed_reason: null,
    bid_status: "none",
    bid_state: "none",
    bid_extended_at: null,
    created_by: "u",
    created_by_name: "U",
    created_at: `${TODAY}T10:00:00Z`,
    tag_ids: [],
    viewer_rating: null,
    viewer_has_voted: false,
    owner_id: null,
    owner_name: null,
    last_contact_on: TODAY,
    last_contact_by: null,
    last_contact_by_name: null,
    follow_up_on: null,
    follow_up_note: null,
    follow_up_user_id: null,
    follow_up_user_name: null,
    ...over,
  }) as RushPipelineCandidate;

const CANDIDATES = [
  prospect("ana", {
    owner_id: "me",
    rating_average: 4.5,
    rating_count: 2,
    vote_count: 3,
  }),
  prospect("ben", {
    stage: "met",
    last_contact_on: "2026-11-01",
    rating_average: 3,
    rating_count: 1,
    vote_count: 0,
  }),
  prospect("cal", {
    stage: "met",
    follow_up_on: TODAY,
    follow_up_user_id: "other",
    bid_status: "extended",
    bid_state: "extended",
    bid_extended_at: `${TODAY}T12:00:00Z`,
    owner_id: "me",
  }),
  prospect("dan", { stage: "old", follow_up_on: "2026-11-30" }),
  prospect("fay", {
    bid_status: "extended",
    bid_state: "accepted",
    bid_extended_at: `${TODAY}T11:00:00Z`,
    owner_id: "me",
  }),
  // Marked joined with no bid given first.
  prospect("gil", { stage: "met", bid_state: "accepted" }),
  prospect("hal", {
    stage: "closed",
    closed_reason: "not_interested",
    bid_state: "declined",
    bid_extended_at: `${TODAY}T09:00:00Z`,
  }),
  prospect("eve", {
    stage: "passed",
    closed_reason: "chapter_passed",
    owner_id: "me",
    rating_average: 5,
    rating_count: 4,
    vote_count: 9,
  }),
];

const options = {
  viewerId: "me",
  staleDays: 7,
  today: TODAY,
  viewResults: true,
};

describe("rushDashboard (#5973)", () => {
  it("counts each board column exactly as the board holds it", () => {
    const dashboard = rushDashboard(STAGES, CANDIDATES, options);
    const columns = rushBoardColumns(STAGES, CANDIDATES);
    const byColumn = rushCandidatesByColumn(columns, CANDIDATES);
    expect(dashboard.funnel).toEqual(
      rushOpenColumns(columns).map((column) => ({
        id: column.id,
        label: column.label,
        count: byColumn.get(column.id)!.length,
      })),
    );
    // A hidden stage that still holds someone keeps its row, as its column.
    // Cal was given a bid, so sits in Bid given; nobody who joined or was
    // closed is in the funnel.
    expect(dashboard.funnel.map((row) => [row.id, row.count])).toEqual([
      ["new", 1],
      ["met", 1],
      ["old", 1],
      ["bid-given", 1],
    ]);
  });

  it("counts open, follow-up, owned and bid numbers from the open prospects", () => {
    const dashboard = rushDashboard(STAGES, CANDIDATES, options);
    expect(dashboard).toMatchObject({
      open: 4, // ana, ben, cal, dan
      needsFollowUp: 1, // ben: 23 days without a contact
      followUpsDue: 1, // cal's, though it isn't the viewer's
      mine: 2, // ana and cal; eve is closed and fay joined
      bidsGiven: 3, // cal, fay and hal, whatever came after
      joined: 2, // fay and gil
    });
  });

  it("ranks the open prospects by average and by votes", () => {
    const { results } = rushDashboard(STAGES, CANDIDATES, options);
    expect(results?.topRated.map((r) => [r.id, r.value, r.count])).toEqual([
      ["ana", 4.5, 2],
      ["ben", 3, 1],
    ]);
    // A prospect with no votes isn't ranked; a closed one never is.
    expect(results?.mostVotes.map((r) => [r.id, r.value])).toEqual([
      ["ana", 3],
    ]);
  });

  it("shows no results without rush:view_results, or when the read left them out", () => {
    expect(
      rushDashboard(STAGES, CANDIDATES, { ...options, viewResults: false })
        .results,
    ).toBeNull();
    const blind = CANDIDATES.map((candidate) => {
      const rest: Partial<RushPipelineCandidate> = { ...candidate };
      delete rest.rating_average;
      delete rest.rating_count;
      delete rest.vote_count;
      return rest as RushPipelineCandidate;
    });
    expect(rushDashboard(STAGES, blind, options).results).toBeNull();
  });

  it("counts nothing as the viewer's before the viewer is known", () => {
    expect(
      rushDashboard(STAGES, CANDIDATES, { ...options, viewerId: null }).mine,
    ).toBe(0);
  });
});

describe("rushSummaryStats", () => {
  it("draws R14Summary's five tiles in its order", () => {
    const dashboard = rushDashboard(STAGES, CANDIDATES, options);
    expect(rushSummaryStats(dashboard)).toEqual([
      { key: "open", label: "Open", value: dashboard.open },
      {
        key: "needsFollowUp",
        label: "Need a follow-up",
        value: dashboard.needsFollowUp,
      },
      {
        key: "followUpsDue",
        label: "Follow-ups due",
        value: dashboard.followUpsDue,
      },
      { key: "bidsGiven", label: "Bids given", value: dashboard.bidsGiven },
      { key: "joined", label: "Joined", value: dashboard.joined },
    ]);
  });
});
