import { describe, expect, it } from "vitest";
import { councilChapterPageFacts } from "./council-chapter-page";
import type { CouncilChapterRow } from "./use-council-chapters";

/** What a chapter's card says of it (#9148): only what is true of it now. */
const NOW = new Date("2026-12-28T12:00:00");
const row = (link: Partial<CouncilChapterRow["link"]>): CouncilChapterRow => ({
  chapter: {
    id: "ch-1",
    name: "Delta Rho",
    mark_text: null,
    color: "#1e3a8a",
    org_archetype: "ifc",
    university: "Northfield",
  },
  link: {
    id: "link-1",
    status: "accepted",
    proposed_by_side: "council",
    created_at: "2026-12-23T12:00:00",
    decided_at: null,
    asked_by: null,
    ...link,
  },
});
const event = (id: string, needed: number, here: number) => ({
  id,
  name: id,
  starts_at: "2026-12-08T23:00:00Z",
  needed,
  here,
});
const counts = {
  chapter_id: "ch-1",
  name: "Delta Rho",
  mark_text: null,
  color: "#1e3a8a",
  invited: false,
  interested: 1,
  bids: 1200,
  bids_out: 2,
  joined: 0,
};
const season = (closes_at: string) => ({
  term: "Fall 2026",
  opens_at: "2026-09-01T00:00:00Z",
  closes_at,
  bid_window_opens_at: null,
  bid_window_closes_at: null,
  status: "open" as const,
  pnm_retention_days: 365,
});
const facts = (...args: Parameters<typeof councilChapterPageFacts>) =>
  councilChapterPageFacts(args[0], { now: NOW, ...args[1] }).map(
    ({ label, value }) => `${label}: ${value}`,
  );

describe("councilChapterPageFacts", () => {
  it("counts a member's events and candidates, and its bids once the season is over", () => {
    const semester = [event("a", 2, 3), event("b", 2, 1), event("c", 0, 5)];
    const chapters = [counts];
    expect(
      facts(row({}), {
        semester,
        recruitment: { season: season("2027-02-01T00:00:00Z"), chapters },
      }),
    ).toEqual([
      "Council events: 1 of 2 full",
      "Picked by: 1 candidate",
      "Bids out: 2",
      "Joined: 0",
    ]);
    expect(
      facts(row({ status: "suspended" }), {
        recruitment: { season: season("2026-12-01T00:00:00Z"), chapters },
      }),
    ).toEqual(["Picked by: 1 candidate", "Bids: 1,200", "Joined: 0"]);
  });

  it("says nothing of what wasn't read, asked or begun", () => {
    expect(facts(row({}))).toEqual([]);
    expect(
      facts(row({}), {
        semester: [event("c", 0, 5)],
        recruitment: { season: null, chapters: [counts] },
      }),
    ).toEqual([]);
  });

  it("says who asked, how to check it, and when", () => {
    const asked = { status: "proposed", proposed_by_side: "chapter" } as const;
    expect(
      facts(
        row({
          ...asked,
          asked_by: {
            name: "Morgan Ellis",
            title: null,
            school_email: "morgan@northfield.edu",
          },
        }),
      ),
    ).toEqual([
      "Asked by: Morgan Ellis",
      "School email: morgan@northfield.edu",
      "Asked: December 23",
    ]);
    expect(facts(row(asked))).toEqual(["Asked: December 23"]);
  });

  it("says when an invite went out, and no day for one that hasn't", () => {
    const invited = { status: "proposed" } as const;
    expect(facts(row(invited))).toEqual(["Invite sent: December 23"]);
    expect(facts(row(invited), { held: true })).toEqual([]);
  });
});
