import { describe, expect, it } from "vitest";
import { rushCandidateFixture, rushStageFixture } from "./rush-fixtures";
import {
  rushBoardLine,
  rushPeopleByStage,
  rushProspectColour,
  rushToDo,
} from "./rush-people";
import type { RushPipelineCandidate } from "./use-rush-pipeline";

/** A Tuesday. */
const TODAY = "2026-11-24";

const STAGES = [
  rushStageFixture("new", "New", "new", 0),
  rushStageFixture("met", "Coffee", "met", 1),
  rushStageFixture("bid_ready", "Bid ready", "bid_ready", 2),
  rushStageFixture("closed", "Closed", "closed", 3),
];

const who = (id: string, over: Partial<RushPipelineCandidate> = {}) =>
  rushCandidateFixture({
    id,
    display_name: id,
    // Two days ago, at noon on any device's clock.
    created_at: "2026-11-22T12:00:00",
    ...over,
  });

describe("a prospect's color", () => {
  it("goes by their stage's category, whatever the chapter calls it", () => {
    expect(rushProspectColour(who("a", { stage: "met" }), STAGES)).toBe("teal");
    expect(rushProspectColour(who("a", { stage: "closed" }), STAGES)).toBe(
      "plain",
    );
  });

  it("goes by the mark that placed them past it", () => {
    const at = (bid_state: "extended" | "accepted") =>
      rushProspectColour(who("a", { stage: "met", bid_state }), STAGES);
    expect(at("extended")).toBe("amber");
    expect(at("accepted")).toBe("green");
  });
});

describe("rushToDo", () => {
  it("puts who is due first, oldest day first, then who has gone quiet with no day set, longest first", () => {
    const groups = rushToDo(
      [
        who("fresh", { last_contact_on: "2026-11-23" }),
        who("due", {
          follow_up_on: TODAY,
          follow_up_note: "Ask him to dinner",
        }),
        who("quiet", { last_contact_on: "2026-11-10" }),
        who("late", { follow_up_on: "2026-11-20" }),
        who("never", { created_at: "2026-11-01T12:00:00" }),
        who("closed", { closed_reason: "withdrew", follow_up_on: TODAY }),
        who("joined", { bid_state: "accepted", follow_up_on: TODAY }),
        who("planned", {
          follow_up_on: "2026-11-30",
          last_contact_on: "2026-11-12",
        }),
      ],
      7,
      TODAY,
    );
    expect(
      groups.map(({ title, people }) => [
        title,
        people.map(({ candidate, line, late }) => [candidate.id, line, late]),
      ]),
    ).toEqual([
      [
        "Reach out today",
        [
          ["late", "Follow up November 20", true],
          ["due", "Ask him to dinner", false],
        ],
      ],
      [
        "Going quiet",
        [
          ["never", "No contact logged yet", true],
          ["quiet", "Last contact November 10", true],
        ],
      ],
    ]);
  });

  it("leaves out a group with nobody in it", () => {
    expect(rushToDo([who("fresh")], 7, TODAY)).toEqual([]);
  });
});

describe("rushBoardLine", () => {
  const line = (over: Partial<RushPipelineCandidate>) =>
    rushBoardLine(who("a", over), 7, TODAY);

  it("says the follow-up that is due, over how long it has been quiet", () => {
    const quiet = { last_contact_on: "2026-11-10" };
    expect(line({ ...quiet, follow_up_on: TODAY })).toEqual({
      line: "Follow up today",
      late: false,
    });
    expect(line(quiet)).toEqual({
      line: "Quiet since November 10",
      late: true,
    });
    expect(line({ created_at: "2026-11-01T12:00:00" })).toEqual({
      line: "No contact logged yet",
      late: true,
    });
  });

  it("says how a vote on them went, over how long it has been quiet", () => {
    expect(
      line({
        last_contact_on: "2026-11-10",
        bid_votes: [
          {
            name_id: "n1",
            vote_id: "v1",
            result: "passed",
            closed_at: `${TODAY}T12:00:00`,
            viewer_sees_names: false,
            names_seen_by: "nobody",
          },
        ],
      }),
    ).toEqual({ line: "Bid vote passed today", late: false });
  });

  it("doesn't call someone quiet once a day is set to reach them", () => {
    expect(
      line({ last_contact_on: "2026-11-10", follow_up_on: "2026-11-30" }),
    ).toEqual({ line: "Contacted November 10", late: false });
  });

  it("says how they stand otherwise, and once the work is over", () => {
    expect(line({ last_contact_on: "2026-11-23" })).toEqual({
      line: "Contacted yesterday",
      late: false,
    });
    expect(
      line({ closed_reason: "no_response", follow_up_on: "2026-11-01" }).late,
    ).toBe(false);
  });
});

describe("rushPeopleByStage", () => {
  const all = [
    who("new-one"),
    who("ready", { stage: "bid_ready" }),
    who("given", { stage: "bid_ready", bid_state: "extended" }),
    who("in", { stage: "bid_ready", bid_state: "accepted" }),
    who("out", { stage: "closed", closed_reason: "no_response" }),
  ];

  it("has whoever is furthest along on top, and the done ones folded last", () => {
    expect(
      rushPeopleByStage(STAGES, all, all).map((people) => [
        people.title,
        people.color,
        people.over,
        people.bidReady,
        people.candidates.map((each) => each.id),
      ]),
    ).toEqual([
      ["Bid given", "amber", false, false, ["given"]],
      ["Bid ready", "amber", false, true, ["ready"]],
      ["New", "plain", false, false, ["new-one"]],
      ["Joined", "green", true, false, ["in"]],
      ["Closed", "plain", true, false, ["out"]],
    ]);
  });

  it("leaves out a stage the filters empty", () => {
    expect(
      rushPeopleByStage(STAGES, all, [all[0]!]).map(({ title }) => title),
    ).toEqual(["New"]);
  });
});
