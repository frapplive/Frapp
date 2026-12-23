import { RUSH_CLOSED_REASON_LABELS } from "@repo/validation";
import { describe, expect, it } from "vitest";
import type { RushPipelineCandidate } from "./use-rush-pipeline";
import {
  rushAddProspectProblem,
  rushWorkSections,
  rushCardLine,
  rushCardMark,
  rushFollowUpFor,
  rushLastContactLine,
  rushOwnerProblem,
  rushRowMark,
} from "./rush-work";

/**
 * The phone's words for a prospect's work (#5934): the list's header, a
 * row's follow-up mark, the prospect screen's lines, and the plain-word
 * refusals for an owner change and a name already on the list.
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
  it("says when they were last contacted and by whom", () => {
    expect(
      rushLastContactLine(
        { last_contact_on: "2026-11-24", last_contact_by_name: "Chris" },
        TODAY,
      ),
    ).toBe("Last contacted today · by Chris");
    expect(
      rushLastContactLine(
        { last_contact_on: "2026-11-20", last_contact_by_name: "Chris" },
        TODAY,
      ),
    ).toBe("Last contacted November 20 · by Chris");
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

describe("a board card's symbol and line (R14Board, #7360)", () => {
  const CARD = {
    ...OPEN,
    bid_extended_at: null,
    bid_answered_at: null,
    created_by_name: "Finn Gallagher",
    origin: "manual" as const,
    possible_duplicate_id: null,
  };

  it("shows the more pressing of due and gone quiet", () => {
    // Added November 1, nobody has reached them in 7 days.
    const quiet = { ...CARD, created_at: "2026-11-01T18:00:00.000Z" };
    expect(rushCardMark(quiet, 7, TODAY)).toEqual({
      kind: "stale",
      status: "waiting",
      word: "Needs follow-up",
    });
    expect(
      rushCardMark({ ...quiet, follow_up_on: "2026-11-23" }, 7, TODAY)?.kind,
    ).toBe("due");
    expect(rushCardMark(CARD, 7, TODAY)).toBeNull();
    // A follow-up not yet due is no symbol.
    expect(
      rushCardMark({ ...CARD, follow_up_on: "2026-11-27" }, 7, TODAY),
    ).toBeNull();
  });

  it("says someone else may be them, after a follow-up due and before going quiet", () => {
    const quiet = {
      ...CARD,
      created_at: "2026-11-01T18:00:00.000Z",
      possible_duplicate_id: "other",
    };
    expect(rushCardMark(quiet, 7, TODAY)).toEqual({
      kind: "duplicate",
      status: "duplicate",
      word: "Possible duplicate",
    });
    expect(
      rushCardMark({ ...quiet, follow_up_on: TODAY }, 7, TODAY)?.kind,
    ).toBe("due");
  });

  it("marks nothing once the work is over, or in a Closed stage", () => {
    const pair = { ...CARD, possible_duplicate_id: "other" };
    expect(
      rushCardMark({ ...pair, closed_reason: "no_response" }, 7, TODAY),
    ).toBeNull();
    expect(rushCardMark(pair, 7, TODAY, true)).toBeNull();
  });

  it("says when they joined or were given a bid, else the last contact, else who added them", () => {
    // Noon on the day, so the day holds in any time zone CI runs in.
    const given = {
      ...CARD,
      last_contact_on: TODAY,
      bid_state: "extended" as const,
      bid_extended_at: "2026-11-23T12:00:00",
    };
    expect(rushCardLine(CARD, TODAY)).toBe("Added by Finn Gallagher");
    expect(rushCardLine({ ...CARD, origin: "pnm" }, TODAY)).toBe(
      "From the interest form",
    );
    expect(
      rushCardLine({ ...CARD, last_contact_on: "2026-11-23" }, TODAY),
    ).toBe("Contacted yesterday");
    expect(rushCardLine(given, TODAY)).toBe("Given yesterday");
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

describe("the phone list's sections", () => {
  const row = (id: string, extra: Partial<RushPipelineCandidate>) =>
    ({ ...OPEN, id, ...extra }) as unknown as RushPipelineCandidate;

  it("sorts each prospect into Due, Going quiet or On track, closed and joined in none", () => {
    const sections = rushWorkSections(
      [
        row("fresh-old", {
          created_at: "2026-11-20T09:00:00.000Z",
          last_contact_on: "2026-11-23",
        }),
        row("due-later", { follow_up_on: TODAY }),
        row("quiet", { created_at: "2026-11-01T09:00:00.000Z" }),
        row("due-first", { follow_up_on: "2026-11-20" }),
        row("closed", {
          closed_reason: "withdrew",
          follow_up_on: "2026-11-20",
        }),
        row("joined", { bid_state: "accepted", follow_up_on: "2026-11-20" }),
        row("given", {
          bid_state: "extended",
          created_at: "2026-11-21T09:00:00.000Z",
        }),
        row("fresh-new", { created_at: "2026-11-23T09:00:00.000Z" }),
        row("quieter", { created_at: "2026-10-01T09:00:00.000Z" }),
        row("planned", {
          follow_up_on: "2026-11-30",
          created_at: "2026-11-01T09:00:00.000Z",
        }),
      ],
      7,
      TODAY,
    );
    expect(
      sections.map((s) => [s.title, s.candidates.map((c) => c.id)]),
    ).toEqual([
      ["Due", ["due-first", "due-later"]],
      ["Going quiet", ["quieter", "quiet", "planned"]],
      ["On track", ["fresh-new", "given", "fresh-old"]],
    ]);
  });

  it("returns every section even when it is empty", () => {
    expect(rushWorkSections([], 7, TODAY).map((s) => s.key)).toEqual([
      "due",
      "quiet",
      "onTrack",
    ]);
  });
});
