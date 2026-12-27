import { describe, expect, it } from "vitest";
import { localIsoDate } from "@repo/formatting";
import {
  RUSH_MORE_CONTACT_KINDS,
  RUSH_QUICK_CONTACT_KINDS,
  rushContactThreadWords,
  rushFollowUpStrip,
  rushNextStage,
  rushProspectMeta,
  rushProspectOriginLine,
  rushBidThreadItems,
  rushProspectThread,
  rushStageChoices,
} from "./rush-prospect";
import { RUSH_NO_BID, rushCandidateFixture } from "./rush-fixtures";
import type { RushStageView } from "./rush-pipeline";
import type {
  RushContact,
  RushNote,
  RushPipelineCandidate,
} from "./use-rush-pipeline";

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

function note(id: string, createdAt: string): RushNote {
  return {
    id,
    candidate_id: "p1",
    author_id: "u3",
    author_name: "Adrian Soto",
    body: "Plays club soccer",
    created_at: createdAt,
    updated_at: createdAt,
  };
}

function stage(
  key: string,
  position: number,
  category: RushStageView["category"] = "met",
  hidden = false,
): RushStageView {
  return { id: key, key, label: key, category, position, hidden };
}

describe("rushProspectThread", () => {
  it("merges the first line, contacts and notes by time, oldest first, split by day", () => {
    const days = rushProspectThread({
      candidate: rushCandidateFixture({ created_at: at(19, 14, 14) }),
      contacts: [
        contact("c2", 25, at(25, 15, 30), { kind: "in_person" }),
        contact("c1", 19, at(19, 18, 40)),
      ],
      notes: [note("n2", at(25, 16, 5)), note("n1", at(21, 21, 48))],
    });
    expect(days.map((day) => day.day)).toEqual([
      dayKey(19),
      dayKey(21),
      dayKey(25),
    ]);
    expect(days.map((day) => day.items.map((item) => item.id))).toEqual([
      ["origin-p1", "c1"],
      ["n1"],
      ["c2", "n2"],
    ]);
  });

  it("puts a contact dated to an earlier day at the head of that day, with no time", () => {
    const days = rushProspectThread({
      candidate: rushCandidateFixture({ created_at: at(19, 9) }),
      contacts: [contact("late", 21, at(25, 10))],
      notes: [note("n1", at(21, 8))],
    });
    const day21 = days.find((day) => day.day === dayKey(21));
    expect(day21?.items.map((item) => item.id)).toEqual(["late", "n1"]);
    expect(day21?.items[0]?.timed).toBe(false);
  });
});

describe("rushContactThreadWords", () => {
  it("names the viewer as You and says what was done", () => {
    const c = contact("c1", 19, at(19, 9), { kind: "event" });
    expect(rushContactThreadWords(c, "u2")).toEqual({
      who: "You",
      what: "saw them at an event",
    });
    expect(rushContactThreadWords(c, "me").who).toBe("Cole Hartman");
  });
});

describe("rushProspectOriginLine", () => {
  it("says how they arrived", () => {
    expect(
      rushProspectOriginLine(
        { origin: "pnm", created_by_name: null },
        "Quad table",
      ),
    ).toBe("Signed up at Quad table");
    expect(
      rushProspectOriginLine(
        { origin: "pnm", created_by_name: null },
        "quad-table",
      ),
    ).toBe("Signed up at Quad table");
    expect(
      rushProspectOriginLine({ origin: "pnm", created_by_name: null }),
    ).toBe("Signed up");
    expect(
      rushProspectOriginLine({
        origin: "manual",
        created_by_name: "Finn Gallagher",
      }),
    ).toBe("Added by Finn Gallagher");
  });
});

describe("contact kinds", () => {
  it("splits the kinds into three chips and the rest", () => {
    expect(RUSH_QUICK_CONTACT_KINDS).toEqual(["text", "call", "in_person"]);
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

describe("rushFollowUpStrip and rushProspectMeta", () => {
  const today = dayKey(20);
  const open = { closed_reason: null, bid_state: "none" } as const;

  it("shows the strip only once the follow-up is due", () => {
    expect(
      rushFollowUpStrip(
        { ...open, follow_up_on: today, follow_up_note: "Invite to dinner" },
        today,
      ),
    ).toEqual({ lead: "Follow up today", note: "Invite to dinner" });
    expect(
      rushFollowUpStrip(
        { ...open, follow_up_on: dayKey(22), follow_up_note: null },
        today,
      ),
    ).toBeNull();
  });

  it("says the stage and the last contact", () => {
    expect(
      rushProspectMeta(
        {
          stage: "met",
          closed_reason: null,
          last_contact_on: dayKey(19),
          ...RUSH_NO_BID,
        },
        [stage("met", 1, "met")],
        today,
      ),
    ).toBe("met · Contacted yesterday");
  });

  it("says when a bid was given, and when they joined", () => {
    const base = {
      ...RUSH_NO_BID,
      stage: "bid_ready",
      closed_reason: null,
      last_contact_on: dayKey(19),
    };
    const stages = [
      stage("bid_ready", 4, "bid_ready"),
      stage("closed", 5, "closed"),
    ];
    const given = {
      ...base,
      bid_state: "extended" as const,
      bid_extended_at: at(19, 20),
    };
    expect(rushProspectMeta(given, stages, today)).toBe("Bid given yesterday");
    // Closed since (they withdrew): the strip says so, and they still have it.
    expect(
      rushProspectMeta(
        { ...given, stage: "closed", closed_reason: "withdrew" },
        stages,
        today,
      ),
    ).toBe("Bid given yesterday");
    expect(
      rushProspectMeta(
        {
          ...given,
          stage: "closed",
          bid_state: "accepted",
          bid_answered_at: at(20, 9),
        },
        stages,
        today,
      ),
    ).toBe("Joined today");
    expect(
      rushProspectMeta(
        {
          ...given,
          stage: "closed",
          closed_reason: "not_interested",
          bid_state: "declined",
          bid_answered_at: at(20, 9),
        },
        stages,
        today,
      ),
    ).toBe("Contacted yesterday");
  });
});

describe("rushBidThreadItems", () => {
  const lines = (over: Parameters<typeof rushCandidateFixture>[0]) =>
    rushBidThreadItems(rushCandidateFixture(over)).map((item) =>
      item.kind === "bid" ? [item.event, item.who, item.what] : [item.kind],
    );
  const given = {
    bid_state: "extended",
    bid_extended_at: at(18, 20, 15),
    bid_extended_by_name: "Adrian Soto",
  } as const;
  const givenLine = ["given", "Adrian Soto", "gave Owen a bid"];

  it("draws nothing before a mark", () => {
    expect(lines({})).toEqual([]);
  });

  it("says who gave them a bid", () => {
    expect(lines(given)).toEqual([givenLine]);
  });

  it("says who marked them joined, and keeps the bid's line", () => {
    expect(
      lines({
        ...given,
        bid_state: "accepted",
        bid_answered_at: at(20, 9),
        bid_answered_by_name: "Cole Hartman",
        bid_answered_via: "member",
      }),
    ).toEqual([givenLine, ["joined", "Cole Hartman", "marked Owen joined"]]);
  });

  it("says someone marked joined with no bid given joined, and nothing else", () => {
    expect(
      lines({
        bid_state: "accepted",
        bid_answered_at: at(20, 9),
        bid_answered_by_name: "Cole Hartman",
        bid_answered_via: "member",
      }),
    ).toEqual([["joined", "Cole Hartman", "marked Owen joined"]]);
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
    ).toEqual(["joined", "Owen", "joined Frapp"]);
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
    ).toEqual(["saidNo", "Finn Gallagher", "marked that Owen said no"]);
  });

  it("says who invited them to Frapp, used or not", () => {
    const invite = {
      sent_at: at(21, 9),
      sent_by_name: "Adrian Soto",
      pending: true,
    };
    const invitedLine = ["invited", "Adrian Soto", "invited Owen to Frapp"];
    expect(lines({ invite })).toEqual([invitedLine]);
    expect(lines({ ...given, invite: { ...invite, pending: false } })).toEqual(
      expect.arrayContaining([givenLine, invitedLine]),
    );
  });

  it("writes each line without a name the read doesn't have", () => {
    const nameless = {
      ...given,
      bid_extended_by_name: null,
      bid_answered_at: at(20, 9),
      bid_answered_via: "member",
    } as const;
    expect(lines({ ...nameless, bid_state: "accepted" })).toEqual([
      ["given", null, "Owen was given a bid"],
      ["joined", null, "Owen was marked joined"],
    ]);
    expect(lines({ ...nameless, bid_state: "declined" }).at(-1)).toEqual([
      "saidNo",
      null,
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

  it("says how the chapter voted, before any bid is marked", () => {
    const vote = {
      name_id: "n1",
      result: "passed",
      closed_at: at(18, 19),
      viewer_sees_names: false,
      names_seen_by: "nobody",
    } as const;
    const items = (...bid_votes: RushPipelineCandidate["bid_votes"]) =>
      rushBidThreadItems(rushCandidateFixture({ bid_votes }));
    expect(items(vote)).toEqual([
      {
        kind: "bid",
        id: "bid-vote-n1",
        at: Date.parse(at(18, 19)),
        timed: true,
        event: "voted",
        who: null,
        what: "The chapter voted to give Owen a bid",
        vote: { nameId: "n1", count: null, locked: false, opensNames: false },
      },
    ]);
    // Whoever may see the count and the names, and a second vote on them.
    expect(
      items(vote, {
        name_id: "n2",
        result: "not_passed",
        closed_at: at(19, 19),
        yes_count: 12,
        no_count: 31,
        abstain_count: 2,
        viewer_sees_names: true,
        names_seen_by: "runner",
      })[1],
    ).toMatchObject({
      id: "bid-vote-n2",
      event: "votedAgainst",
      what: "The chapter voted not to give Owen a bid",
      vote: {
        nameId: "n2",
        count: "12\u00a0yes, 31\u00a0no, 2\u00a0abstained",
        locked: true,
        opensNames: true,
      },
    });
    // A count every member may read has no lock.
    expect(
      items({
        ...vote,
        yes_count: 39,
        no_count: 4,
        abstain_count: 0,
        viewer_sees_names: true,
        names_seen_by: "everyone",
      })[0],
    ).toMatchObject({
      vote: { count: "39\u00a0yes, 4\u00a0no", locked: false },
    });
    // And beside the marks that stand.
    expect(
      rushBidThreadItems(rushCandidateFixture({ ...given, bid_votes: [vote] }))
        .map((item) => item.id)
        .sort(),
    ).toEqual(["bid-given-p1", "bid-vote-n1"]);
  });

  it("puts the marks' lines in the thread by time", () => {
    const days = rushProspectThread({
      candidate: rushCandidateFixture({
        created_at: at(15, 9),
        ...given,
        bid_extended_at: at(18, 20),
      }),
      contacts: [contact("c1", 19, at(19, 10))],
      notes: [note("n1", at(18, 20))],
    });
    expect(days.map((day) => day.items.map((item) => item.id))).toEqual([
      ["origin-p1"],
      ["bid-given-p1", "n1"],
      ["c1"],
    ]);
  });
});
