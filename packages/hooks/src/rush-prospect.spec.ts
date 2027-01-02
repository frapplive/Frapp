import { describe, expect, it } from "vitest";
import { localIsoDate } from "@repo/formatting";
import {
  RUSH_MORE_CONTACT_KINDS,
  RUSH_QUICK_CONTACTS,
  rushFollowUpCard,
  rushNextStage,
  rushProspectHead,
  rushProspectHistory,
  rushStageChoices,
} from "./rush-prospect";
import { rushCandidateFixture, rushStageFixture } from "./rush-fixtures";
import type { RushStageView } from "./rush-pipeline";
import type { RushContact, RushPipelineCandidate } from "./use-rush-pipeline";

/**
 * Every moment is built from local clock parts, so its day on this device
 * is the day written here in any time zone (Tokyo or UTC alike).
 */
function at(day: number, hour: number, minute = 0): string {
  return new Date(2026, 0, day, hour, minute).toISOString();
}
function dayKey(day: number): string {
  return localIsoDate(new Date(2026, 0, day, 12));
}

function contact(
  id: string,
  on: number,
  loggedAt: string,
  overrides: Partial<RushContact> = {},
): RushContact {
  return {
    id,
    candidate_id: "p1",
    logged_by: "u2",
    logged_by_name: "Cole Hartman",
    kind: "text",
    contacted_on: dayKey(on),
    created_at: loggedAt,
    ...overrides,
  } as RushContact;
}

function stage(
  key: string,
  position: number,
  category: RushStageView["category"] = "met",
  hidden = false,
): RushStageView {
  return { id: key, key, label: key, category, position, hidden };
}

const TODAY = dayKey(20);

/** Everything that has happened, newest first, as "title | line". */
function history(
  over: Partial<RushPipelineCandidate>,
  contacts: RushContact[] = [],
  sourceLabel: string | null = null,
) {
  return rushProspectHistory({
    candidate: rushCandidateFixture({ created_at: at(5, 9), ...over }),
    contacts,
    sourceLabel,
    viewerId: "me",
    today: TODAY,
  });
}

describe("rushProspectHistory", () => {
  it("is newest first, each with its day and what was said of it", () => {
    expect(
      history({ created_at: at(10, 14) }, [
        contact("c1", 12, at(12, 18), { note: "Free most evenings" }),
        contact("c2", 19, at(19, 15), { kind: "in_person", logged_by: "me" }),
      ]).map(({ title, line }) => [title, line]),
    ).toEqual([
      ["You met them in person", "Yesterday"],
      ["Cole texted", "January 12 · Free most evenings"],
      ["Finn added them", "January 10"],
    ]);
  });

  it("puts a contact dated to an earlier day before everything timed that day", () => {
    const ids = history({ created_at: at(9, 9) }, [
      contact("late", 11, at(15, 10)),
      contact("timed", 11, at(11, 8)),
    ]).map((item) => item.id);
    expect(ids).toEqual(["timed", "late", "origin-p1"]);
  });

  it("says how they got here", () => {
    const first = (
      over: Partial<RushPipelineCandidate>,
      source: string | null = null,
    ) => history(over, [], source).at(-1);
    expect(first({ created_by: "me" })?.title).toBe("You added them");
    const signedUp = { origin: "pnm", created_by_name: null } as const;
    expect(first(signedUp)).toMatchObject({
      title: "Signed up",
      mark: { kind: "signedUp" },
    });
    expect(first(signedUp, "quad-table")?.title).toBe(
      "Signed up at Quad table",
    );
  });
});

describe("contact kinds", () => {
  it("splits the kinds into three buttons and the rest", () => {
    expect(RUSH_QUICK_CONTACTS.map(({ kind }) => kind)).toEqual([
      "text",
      "call",
      "in_person",
    ]);
    expect(RUSH_MORE_CONTACT_KINDS).toEqual(["social_dm", "email", "event"]);
  });
});

describe("rushNextStage", () => {
  const stages = [
    stage("new", 0, "new"),
    stage("met", 1, "met"),
    stage("secret", 2, "met", true),
    stage("engaged", 3, "engaged"),
    stage("closed", 4, "closed"),
  ];
  const base = {
    id: "p1",
    closed_reason: null,
    bid_state: "none",
    created_at: at(1, 9),
  } as const;

  it("is the next visible working stage", () => {
    expect(rushNextStage({ ...base, stage: "new" }, stages)?.key).toBe("met");
    expect(rushNextStage({ ...base, stage: "secret" }, stages)?.key).toBe(
      "engaged",
    );
  });

  it("is nothing past the last working stage, when closed, or with a bid given", () => {
    expect(rushNextStage({ ...base, stage: "engaged" }, stages)).toBeNull();
    expect(rushNextStage({ ...base, stage: "closed" }, stages)).toBeNull();
    expect(
      rushNextStage({ ...base, stage: "met", bid_state: "extended" }, stages),
    ).toBeNull();
  });

  it("offers a hidden stage in the picker only while the prospect is in it", () => {
    expect(
      rushStageChoices({ stage: "secret" }, stages).map((s) => s.key),
    ).toContain("secret");
    expect(
      rushStageChoices({ stage: "met" }, stages).map((s) => s.key),
    ).not.toContain("secret");
  });
});

describe("rushFollowUpCard", () => {
  const card = (over: Partial<RushPipelineCandidate>) =>
    rushFollowUpCard(rushCandidateFixture(over), "me", TODAY);

  it("says what to do, when, and whose it is when it isn't the viewer's", () => {
    expect(
      card({
        follow_up_on: TODAY,
        follow_up_note: "Invite to dinner",
        follow_up_user_id: "me",
      }),
    ).toEqual({
      title: "Invite to dinner",
      line: "Follow up today",
      late: false,
    });
    expect(
      card({
        follow_up_on: dayKey(18),
        follow_up_user_id: "u2",
        follow_up_user_name: "Cole Hartman",
      }),
    ).toMatchObject({ title: "Follow up", late: true });
    expect(
      card({
        follow_up_on: dayKey(18),
        follow_up_user_id: "u2",
        follow_up_user_name: "Cole Hartman",
      })?.line,
    ).toMatch(/ · For Cole/);
  });

  it("is nothing with none set, and once the work is over", () => {
    expect(card({})).toBeNull();
    expect(
      card({ follow_up_on: TODAY, closed_reason: "no_response" }),
    ).toBeNull();
    expect(card({ follow_up_on: TODAY, bid_state: "accepted" })).toBeNull();
  });
});

describe("rushProspectHead", () => {
  const STAGES = [
    rushStageFixture("new", "New", "new", 0),
    rushStageFixture("met", "Met", "met", 1),
    rushStageFixture("bid_ready", "Bid ready", "bid_ready", 2),
    rushStageFixture("closed", "Closed", "closed", 3),
  ];
  const head = (
    over: Partial<RushPipelineCandidate>,
    { viewResults = false, classYear = null as number | null } = {},
  ) =>
    rushProspectHead({
      candidate: rushCandidateFixture(over),
      stages: STAGES,
      viewResults,
      classYear,
      viewerId: "me",
      today: TODAY,
    });

  it("says whose they are and their class", () => {
    expect(head({ owner_id: "me" }, { classYear: 2029 }).by).toBe(
      "Your prospect · Class of 2029",
    );
    expect(head({ owner_id: "u2", owner_name: "Devin Okafor" }).by).toBe(
      "Devin's prospect",
    );
    expect(head({ created_by: "me" }).by).toBe("Added by you");
    expect(head({ origin: "pnm", created_by_name: null }).by).toBe("Signed up");
  });

  it("shows the rating only to a role that sees results", () => {
    const rated = { rating_average: 4.25, rating_count: 5 };
    expect(head(rated).rating).toBeNull();
    expect(head(rated, { viewResults: true }).rating).toEqual({
      average: "4.3",
      from: "from 5 ratings",
    });
  });

  it("counts the stages up to their own, and names the next", () => {
    expect(head({ stage: "met" })).toMatchObject({
      initials: "OB",
      color: "teal",
      track: { at: 2, of: 3, stage: "Met", next: "Next: Bid ready" },
      stands: null,
    });
    expect(head({ stage: "bid_ready" }).track?.next).toBeNull();
  });

  it("fills them all for someone a mark placed, in the mark's words", () => {
    expect(
      head({
        stage: "met",
        bid_state: "extended",
        bid_extended_at: at(19, 20),
      }).track,
    ).toEqual({ at: 3, of: 3, stage: "Bid given yesterday", next: null });
    expect(
      head({
        stage: "closed",
        bid_state: "accepted",
        bid_answered_at: at(20, 9),
      }).track?.stage,
    ).toBe("Joined today");
  });

  it("says why a closed one was, in place of the stages", () => {
    expect(
      head({ stage: "closed", closed_reason: "not_interested" }),
    ).toMatchObject({ track: null, stands: "Closed, not interested" });
    expect(head({ stage: "closed" }).stands).toBe("Closed");
  });
});

describe("the marks in what has happened", () => {
  /** Each mark's event and words, oldest first. */
  const lines = (over: Partial<RushPipelineCandidate>) =>
    history(over)
      .reverse()
      .flatMap(({ mark, title }) =>
        mark.kind === "bid" ? [[mark.event, title]] : [],
      );
  const given = {
    bid_state: "extended",
    bid_extended_at: at(18, 20, 15),
    bid_extended_by_name: "Adrian Soto",
  } as const;
  const givenLine = ["given", "Adrian gave Owen a bid"];

  it("draws nothing before a mark", () => {
    expect(lines({})).toEqual([]);
  });

  it("says who gave them a bid, and who marked them joined", () => {
    expect(lines(given)).toEqual([givenLine]);
    const joined = {
      bid_state: "accepted",
      bid_answered_at: at(20, 9),
      bid_answered_by_name: "Cole Hartman",
      bid_answered_via: "member",
    } as const;
    const joinedLine = ["joined", "Cole marked Owen joined"];
    expect(lines({ ...given, ...joined })).toEqual([givenLine, joinedLine]);
    // Marked joined with no bid given.
    expect(lines(joined)).toEqual([joinedLine]);
  });

  it("makes them the subject when their invite marked it", () => {
    expect(
      lines({
        ...given,
        user_id: "u9",
        bid_state: "accepted",
        bid_answered_at: at(20, 9),
        bid_answered_via: "pnm",
      }).at(-1),
    ).toEqual(["joined", "Owen joined Frapp"]);
  });

  it("says who marked that they said no", () => {
    expect(
      lines({
        ...given,
        bid_state: "declined",
        bid_answered_at: at(20, 9),
        bid_answered_by_name: "Finn Gallagher",
        bid_answered_via: "member",
      }).at(-1),
    ).toEqual(["saidNo", "Finn marked that Owen said no"]);
  });

  it("says who invited them to Frapp, used or not", () => {
    const invite = {
      sent_at: at(19, 9),
      sent_by_name: "Adrian Soto",
      pending: true,
    };
    const invitedLine = ["invited", "Adrian invited Owen to Frapp"];
    expect(lines({ invite })).toEqual([invitedLine]);
    expect(lines({ ...given, invite: { ...invite, pending: false } })).toEqual([
      givenLine,
      invitedLine,
    ]);
  });

  it("writes each line without a name the read doesn't have", () => {
    const nameless = {
      ...given,
      bid_extended_by_name: null,
      bid_answered_at: at(20, 9),
      bid_answered_via: "member",
    } as const;
    expect(lines({ ...nameless, bid_state: "accepted" })).toEqual([
      ["given", "Owen was given a bid"],
      ["joined", "Owen was marked joined"],
    ]);
    expect(lines({ ...nameless, bid_state: "declined" }).at(-1)).toEqual([
      "saidNo",
      "Owen said no",
    ]);
  });

  it("ignores an answer left on a bid that is only given", () => {
    expect(
      lines({
        ...given,
        bid_answered_at: at(20, 9),
        bid_answered_via: "system",
      }),
    ).toEqual([givenLine]);
  });

  it("says how the chapter voted, and the count to whoever may see it", () => {
    const vote = {
      name_id: "n1",
      vote_id: "v1",
      result: "passed",
      closed_at: at(18, 19),
      viewer_sees_names: false,
      names_seen_by: "nobody",
    } as const;
    const first = (each: RushPipelineCandidate["bid_votes"][number]) =>
      history({ bid_votes: [each] })[0];
    expect(first(vote)).toEqual({
      id: "bid-vote-n1",
      mark: { kind: "bid", event: "voted" },
      title: "The chapter voted to give Owen a bid",
      line: "Sunday",
      vote: {
        nameId: "n1",
        voteId: "v1",
        locked: false,
        opensNames: false,
      },
    });
    expect(
      first({
        ...vote,
        result: "not_passed",
        yes_count: 12,
        no_count: 31,
        abstain_count: 2,
        viewer_sees_names: true,
        names_seen_by: "runner",
      }),
    ).toMatchObject({
      mark: { event: "votedAgainst" },
      title: "The chapter voted not to give Owen a bid",
      line: "Sunday · 12\u00a0yes, 31\u00a0no, 2\u00a0abstained",
      vote: { locked: true, opensNames: true },
    });
    // A count every member may read has no lock.
    expect(
      first({
        ...vote,
        yes_count: 39,
        no_count: 4,
        abstain_count: 0,
        viewer_sees_names: true,
        names_seen_by: "everyone",
      }),
    ).toMatchObject({
      line: "Sunday · 39\u00a0yes, 4\u00a0no",
      vote: { locked: false },
    });
    // And beside the marks that stand.
    expect(
      history({ ...given, bid_votes: [vote] }).map((item) => item.id),
    ).toEqual(["bid-given-p1", "bid-vote-n1", "origin-p1"]);
  });
});
