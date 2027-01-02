import { RUSH_CLOSED_REASON_LABELS } from "@repo/validation";
import { describe, expect, it } from "vitest";
import type { RushPipelineCandidate } from "./use-rush-pipeline";
import {
  rushAddProspectProblem,
  rushCardLine,
  rushFollowUpFor,
  rushLastContactLine,
  rushOwnerProblem,
  rushRowMark,
} from "./rush-work";

/**
 * The words for a prospect's work (#5934): a row's follow-up mark, how they
 * stand, and the plain-word refusals for an owner change and a name already on
 * the list.
 */

// A Tuesday.
const TODAY = "2026-11-24";

const OPEN = {
  closed_reason: null,
  bid_state: "none" as RushPipelineCandidate["bid_state"],
  created_at: "2026-11-22T18:00:00.000Z",
  last_contact_on: null,
  last_contact_by_name: null,
  follow_up_on: null,
  follow_up_note: null,
  follow_up_user_id: null,
  follow_up_user_name: null,
  owner_id: null,
  owner_name: null,
};

describe("a row's follow-up mark", () => {
  it("names a follow-up's day, loud once it is due", () => {
    expect(
      rushRowMark({ ...OPEN, follow_up_on: "2026-11-26" }, 7, TODAY),
    ).toEqual({ label: "Follow-up Thursday", tone: "planned" });
    expect(rushRowMark({ ...OPEN, follow_up_on: TODAY }, 7, TODAY)).toEqual({
      label: "Follow-up today",
      tone: "due",
    });
  });

  it("says Needs follow-up for a prospect nobody has reached in the stale days", () => {
    expect(
      rushRowMark({ ...OPEN, last_contact_on: "2026-11-10" }, 7, TODAY),
    ).toEqual({ label: "Needs follow-up", tone: "stale" });
    expect(
      rushRowMark({ ...OPEN, last_contact_on: "2026-11-23" }, 7, TODAY),
    ).toBeNull();
  });

  it("marks nothing on someone who joined, whose work is done", () => {
    expect(
      rushRowMark(
        {
          ...OPEN,
          bid_state: "accepted" as const,
          follow_up_on: TODAY,
          last_contact_on: "2026-10-01",
        },
        7,
        TODAY,
      ),
    ).toBeNull();
  });

  it("marks nothing on a closed prospect", () => {
    expect(
      rushRowMark(
        {
          ...OPEN,
          closed_reason: "no_response",
          follow_up_on: TODAY,
          last_contact_on: "2026-10-01",
        },
        7,
        TODAY,
      ),
    ).toBeNull();
  });
});

describe("the prospect screen's lines", () => {
  it("says when they were last contacted, by weekday in the past week", () => {
    const on = (day: string) =>
      rushLastContactLine({ last_contact_on: day }, TODAY);
    expect(on("2026-11-24")).toBe("Contacted today");
    expect(on("2026-11-20")).toBe("Contacted Friday");
    expect(on("2026-11-10")).toBe("Contacted November 10");
    expect(rushLastContactLine(OPEN, TODAY)).toBe("No contact logged yet");
  });

  it("says who a follow-up is for only when it isn't the viewer", () => {
    const set = {
      follow_up_on: TODAY,
      follow_up_user_id: "chris",
      follow_up_user_name: "Chris",
    };
    expect(rushFollowUpFor(set, "me")).toBe("For Chris");
    expect(rushFollowUpFor(set, "chris")).toBeNull();
  });
});

describe("plain-word refusals", () => {
  it("says someone claimed them first, or the member can't work prospects", () => {
    expect(rushOwnerProblem({ status: 409 })).toBe(
      "Someone else claimed them first.",
    );
    expect(rushOwnerProblem({ status: 400 })).toMatch(/can't work prospects/);
    expect(rushOwnerProblem({ status: 500 })).toBeNull();
  });

  it("says a name is already on the list", () => {
    expect(rushAddProspectProblem({ status: 409 }, "Jordan Reyes")).toBe(
      "Jordan Reyes is already on the list. Add something to tell them apart, like a last initial.",
    );
    expect(rushAddProspectProblem({ status: 500 }, "Jordan")).toBeNull();
  });
});

describe("a card's line (R14Board, #7360)", () => {
  const CARD = {
    ...OPEN,
    bid_extended_at: null,
    bid_answered_at: null,
    bid_votes: [],
    created_by_name: "Finn Gallagher",
    origin: "manual" as const,
  };

  it("says when they joined or were given a bid, else the last contact, else who added them", () => {
    // Noon on the day, so the day holds in any time zone CI runs in.
    const given = {
      ...CARD,
      last_contact_on: TODAY,
      bid_state: "extended" as const,
      bid_extended_at: "2026-11-23T12:00:00",
    };
    expect(rushCardLine(CARD, TODAY)).toBe("Added by Finn Gallagher");
    expect(
      rushCardLine(
        { ...CARD, origin: "pnm", created_at: "2026-11-22T12:00:00" },
        TODAY,
      ),
    ).toBe("Signed up Sunday");
    expect(
      rushCardLine({ ...CARD, last_contact_on: "2026-11-23" }, TODAY),
    ).toBe("Contacted yesterday");
    expect(rushCardLine(given, TODAY)).toBe("Bid given yesterday");
    expect(
      rushCardLine(
        {
          ...given,
          bid_state: "accepted",
          bid_answered_at: "2026-11-24T12:00:00",
        },
        TODAY,
      ),
    ).toBe("Joined today");
  });

  it("says how the chapter voted on them, until somebody is in touch again", () => {
    const vote = (closed_at: string, result: "passed" | "not_passed") => ({
      name_id: closed_at,
      vote_id: "v1",
      result,
      closed_at,
      viewer_sees_names: false,
      names_seen_by: "nobody" as const,
    });
    const voted = {
      ...CARD,
      last_contact_on: "2026-11-20",
      bid_votes: [
        vote("2026-11-22T12:00:00", "not_passed"),
        vote("2026-11-23T12:00:00", "passed"),
      ],
    };
    expect(rushCardLine(voted, TODAY)).toBe("Bid vote passed yesterday");
    expect(
      rushCardLine({ ...voted, bid_votes: voted.bid_votes.slice(0, 1) }, TODAY),
    ).toBe("Bid vote didn't pass Sunday");
    expect(rushCardLine({ ...voted, last_contact_on: TODAY }, TODAY)).toBe(
      "Contacted today",
    );
  });

  it("says why someone was closed, a no to a bid in its own words", () => {
    expect(
      rushCardLine(
        {
          ...CARD,
          bid_state: "declined",
          bid_extended_at: "2026-11-23T12:00:00",
          closed_reason: "not_interested",
        },
        TODAY,
      ),
    ).toBe("Said no to a bid");
    expect(
      rushCardLine(
        {
          ...CARD,
          bid_state: "extended",
          bid_extended_at: "2026-11-23T12:00:00",
          closed_reason: "withdrew",
        },
        TODAY,
      ),
    ).toBe(RUSH_CLOSED_REASON_LABELS.withdrew);
  });
});
