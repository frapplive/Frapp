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
  rushProspectThread,
  rushStageChoices,
} from "./rush-prospect";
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
      candidate: { id: "p1", created_at: at(19, 14, 14) },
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
      candidate: { id: "p1", created_at: at(19, 9) },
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
        },
        [stage("met", 1, "met")],
        today,
      ),
    ).toBe("met · Last contacted yesterday · by Chris");
  });
});
