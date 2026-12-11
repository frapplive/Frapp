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
import type { RushContact, RushNote } from "./use-rush-pipeline";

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
      today: dayKey(26),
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
      today: dayKey(26),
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

  it("is nothing past the last working stage, when closed, or with a bid out", () => {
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
          last_contact_by_name: "Chris",
          ...RUSH_NO_BID,
        },
        [stage("met", 1, "met")],
        today,
      ),
    ).toBe("met · Last contacted yesterday · by Chris");
  });

  it("says since when a bid is out, and when it was accepted", () => {
    const base = {
      ...RUSH_NO_BID,
      stage: "bid_ready",
      closed_reason: null,
      last_contact_on: dayKey(19),
      last_contact_by_name: "Chris",
    };
    const stages = [stage("bid_ready", 4, "bid_ready")];
    expect(
      rushProspectMeta(
        { ...base, bid_state: "extended", bid_extended_at: at(19, 20) },
        stages,
        today,
        new Date(2026, 0, 20, 12),
      ),
    ).toBe("Bid out since yesterday");
    // Closed since (it withdrew): the closed reason stays.
    expect(
      rushProspectMeta(
        {
          ...base,
          stage: "closed",
          closed_reason: "withdrew",
          bid_state: "extended",
          bid_extended_at: at(19, 20),
        },
        [stage("closed", 5, "closed")],
        today,
        new Date(2026, 0, 20, 12),
      ),
    ).toMatch(/^closed · Withdrew/i);
    expect(
      rushProspectMeta(
        {
          ...base,
          bid_state: "accepted",
          bid_extended_at: at(12, 20),
          bid_answered_at: at(20, 9),
        },
        stages,
        today,
      ),
    ).toBe("Accepted today");
    expect(
      rushProspectMeta(
        { ...base, bid_state: "expired", bid_extended_at: at(12, 20) },
        stages,
        today,
      ),
    ).toBe("bid_ready · Last contacted yesterday · by Chris");
  });
});

describe("rushBidThreadItems", () => {
  const today = dayKey(20);
  const NOW = new Date(2026, 0, 20, 12);
  const lines = (over: Parameters<typeof rushCandidateFixture>[0]) =>
    rushBidThreadItems(rushCandidateFixture(over), today, NOW).map((item) =>
      item.kind === "bid"
        ? [item.event, item.who, item.what, item.detail]
        : [item.kind],
    );

  it("draws nothing before a bid", () => {
    expect(lines({})).toEqual([]);
  });

  it("says who extended an open bid and until when", () => {
    expect(
      lines({
        bid_state: "extended",
        bid_extended_at: at(18, 20, 15),
        bid_extended_by_name: "Adrian Soto",
        bid_expires_at: at(22, 23),
      }),
    ).toEqual([
      ["extended", "Adrian Soto", "extended a bid, open until Thursday", null],
    ]);
  });

  it("says no open-until once the bid is past its day or the prospect closed", () => {
    const out = {
      bid_state: "extended" as const,
      bid_extended_at: at(18, 20),
      bid_extended_by_name: "Adrian Soto",
    };
    // Past its day, before the hourly sweep flips its state.
    expect(lines({ ...out, bid_expires_at: at(19, 23, 30) })[0]?.[2]).toBe(
      "extended a bid",
    );
    expect(
      lines({
        ...out,
        bid_expires_at: at(22, 23),
        closed_reason: "withdrew",
      })[0]?.[2],
    ).toBe("extended a bid");
  });

  it("adds a recorded yes while it waits to be confirmed", () => {
    expect(
      lines({
        bid_state: "extended",
        bid_extended_at: at(18, 20),
        bid_extended_by_name: "Cole Hartman",
        bid_acceptance_recorded_at: at(20, 11, 40),
        bid_acceptance_recorded_by_name: "Cole Hartman",
        bid_confirm_emailed: true,
      }),
    ).toEqual([
      ["extended", "Cole Hartman", "extended a bid", null],
      ["recorded", "Cole Hartman", "recorded that Owen accepted", null],
      ["emailed", "Owen", "was emailed to confirm", null],
    ]);
  });

  it("says the prospect confirmed from the email and was invited", () => {
    expect(
      lines({
        bid_state: "accepted",
        bid_extended_at: at(18, 20),
        bid_extended_by_name: "Cole Hartman",
        bid_answered_at: at(20, 9, 12),
        bid_answered_via: "pnm",
        bid_invite_sent: true,
      }),
    ).toEqual([
      ["extended", "Cole Hartman", "extended a bid", null],
      ["confirmed", "Owen", "confirmed from the email", null],
      ["invited", "Owen", "was invited to join", null],
    ]);
  });

  it("ends a bid as declined, rescinded with its reason, or expired", () => {
    const extended = {
      bid_extended_at: at(18, 20),
      bid_extended_by_name: "Cole Hartman",
      bid_answered_at: at(20, 9),
    };
    expect(
      lines({
        ...extended,
        bid_state: "declined",
        bid_answered_by_name: "Finn Gallagher",
      }).at(-1),
    ).toEqual([
      "declined",
      "Finn Gallagher",
      "recorded that Owen declined",
      null,
    ]);
    expect(
      lines({
        ...extended,
        bid_state: "rescinded",
        bid_answered_by_name: "Cole Hartman",
        bid_rescind_reason: "Missed the grade check",
      }).at(-1),
    ).toEqual([
      "rescinded",
      "Cole Hartman",
      "rescinded the bid",
      "Missed the grade check",
    ]);
    expect(
      lines({
        ...extended,
        bid_state: "expired",
        bid_answered_via: "system",
      }).at(-1),
    ).toEqual(["expired", null, "The bid expired with no answer", null]);
  });

  it("puts the bid's lines in the thread by time", () => {
    const days = rushProspectThread({
      candidate: rushCandidateFixture({
        created_at: at(15, 9),
        bid_state: "extended",
        bid_extended_at: at(18, 20),
        bid_extended_by_name: "Cole Hartman",
      }),
      contacts: [contact("c1", 19, at(19, 10))],
      notes: [note("n1", at(18, 20))],
      today,
    });
    expect(days.map((day) => day.items.map((item) => item.id))).toEqual([
      ["origin-p1"],
      ["bid-extended-p1", "n1"],
      ["c1"],
    ]);
  });
});
