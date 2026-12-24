import { describe, expect, it } from "vitest";
import type { SchoolPage, SchoolPageCandidate } from "@repo/validation";
import {
  schoolCandidateLines,
  schoolExportRows,
  schoolPageLine,
  schoolPageViews,
  schoolShareName,
  schoolSharePlaceholder,
  schoolShareStanding,
} from "./council-school";

const NOW = new Date("2027-01-20T18:00:00.000Z");
const DR = { name: "Delta Rho", mark_text: null };
const BT = { name: "Beta Theta", mark_text: null };
const OWEN: SchoolPageCandidate = {
  id: "p1",
  first_name: "Owen",
  last_name: "Bradley",
  preferred_name: null,
  class_year: 2030,
  registered_at: "2027-01-18T18:00:00.000Z",
  school_email: "owen@northfield.edu",
  phone: "+15185550100",
  has_phone: null,
  joined: [DR],
  forms: [
    { chapter: null, filled_at: "" },
    { chapter: BT, filled_at: "" },
  ],
  picked: [DR, BT],
};
const PAGE: SchoolPage = {
  council_id: "c1",
  council_name: "Interfraternity Council",
  council_mark_text: null,
  term: "Spring 2027",
  shared_by: "Jordan Reyes",
  pieces: ["names"],
  numbers: null,
  chapters: null,
  candidates: [OWEN],
  officers: null,
};

describe("who a school address is", () => {
  const share = { email: "dana.whitlock@northfield.edu" };
  it("is the person once they have a name, and the address until then", () => {
    expect(schoolShareName({ ...share, opened_by_name: null })).toBe(
      share.email,
    );
    expect(schoolShareName({ ...share, opened_by_name: "dana.whitlock" })).toBe(
      share.email,
    );
    expect(schoolShareName({ ...share, opened_by_name: "Dana Whitlock" })).toBe(
      "Dana Whitlock",
    );
  });

  it("says whether they were emailed, and when they opened it", () => {
    const standing = (opened_at: string | null, mail_due_at: string | null) =>
      schoolShareStanding({ opened_at, mail_due_at }, NOW);
    expect(standing(null, NOW.toISOString())).toBe("Not emailed yet");
    expect(standing(null, null)).toBe("Not opened yet");
    expect(standing(NOW.toISOString(), null)).toBe("Opened today");
  });

  it("asks for an address at the school, and not the officer's own", () => {
    expect(schoolSharePlaceholder(["northfield.edu"])).toBe(
      "name@northfield.edu",
    );
    expect(schoolSharePlaceholder(["mwsu.edu", "northfield.edu"])).toBe(
      "name@school.edu",
    );
  });
});

describe("the school's page", () => {
  it("has a list only for what is shared", () => {
    expect(schoolPageViews(PAGE).map(({ value }) => value)).toEqual([
      "candidates",
    ]);
    expect(
      schoolPageViews({ candidates: null, chapters: null, officers: null }),
    ).toEqual([]);
  });

  it("names the season and who shared it, or what of it is known", () => {
    expect(schoolPageLine(PAGE)).toBe("Spring 2027 · shared by Jordan Reyes");
    expect(schoolPageLine({ term: null, shared_by: "Jordan Reyes" })).toBe(
      "Shared by Jordan Reyes",
    );
    expect(schoolPageLine({ term: null, shared_by: null })).toBeNull();
  });

  it("says a phone is on file on the preview, which holds no number", () => {
    expect(schoolCandidateLines(OWEN).contact).toBe(
      "owen@northfield.edu · (518) 555-0100",
    );
    expect(
      schoolCandidateLines({
        ...OWEN,
        school_email: null,
        phone: null,
        has_phone: true,
      }).contact,
    ).toBe("Phone on file");
  });

  it("says the forms and every chapter picked where there are no columns", () => {
    expect(schoolCandidateLines(OWEN)).toMatchObject({
      meta: "2030 · joined Delta Rho",
      picks: "Council's form, Beta Theta's form · picked Delta Rho, Beta Theta",
    });
  });
});

describe("the school's download", () => {
  it("has no column for a piece that isn't shared", () => {
    const [row] = schoolExportRows(PAGE, "candidates", NOW);
    expect(Object.keys(row!)).toEqual([
      "Name",
      expect.any(String),
      expect.any(String),
      expect.any(String),
    ]);
    expect(Object.values(row!).join()).not.toMatch(/518|northfield|Delta/);
  });

  it("holds every form and chapter once they are", () => {
    const [row] = schoolExportRows(
      { ...PAGE, pieces: ["names", "emails", "phones", "joined", "picks"] },
      "candidates",
      NOW,
    );
    const said = Object.values(row!);
    expect(said).toContain("owen@northfield.edu");
    expect(said).toContain("Council's form; Beta Theta's form");
    expect(said).toContain("Delta Rho; Beta Theta");
  });

  it("leaves the chapters' numbers out until they are shared", () => {
    const chapters = [{ ...DR, id: "dr", interested: 44, joined: 2 }];
    const rows = (pieces: SchoolPage["pieces"]) =>
      schoolExportRows({ ...PAGE, pieces, chapters }, "chapters", NOW);
    expect(rows(["chapters"])).toEqual([{ Chapter: "Delta Rho" }]);
    expect(rows(["chapter_numbers", "chapters"])).toEqual([
      { Chapter: "Delta Rho", Interested: "44", Joined: "2" },
    ]);
  });
});
