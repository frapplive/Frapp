import { describe, expect, it } from "vitest";
import { COUNCIL_RECRUITMENT_WORDS } from "./council-recruitment";
import {
  COUNCIL_FORM_WORDS as WORDS,
  councilFormLeftOff,
  councilFormPlaces,
  councilFormStanding,
  type CouncilFormSettings,
} from "./council-form";

/** What a council's sign-up form page says about itself (#8802). */
const NOW = new Date("2027-01-11T15:00:00.000Z");
const code = (label: string) => ({
  id: `id-${label}`,
  label,
  path: `/f/abc?src=${label}`,
  created_at: "2027-01-02T00:00:00.000Z",
});
const SETTINGS = {
  form: { id: "form-1", slug: "abc", path: "/f/abc", is_open: true },
  labels: [code("involvement-fair"), code("quad-table")],
  approved: true,
  takes_signups: true,
  opens_at: null,
  chapters: 22,
  left_off: [],
} as unknown as CouncilFormSettings;
const came = (
  ...forms: { chapter_id: string | null; label: string | null }[]
) =>
  ({
    forms: forms.map((form) => ({
      ...form,
      filled_at: "2027-01-11T00:00:00Z",
    })),
  }) as never;
const council = (label: string | null) => ({ chapter_id: null, label });

describe("where they signed up", () => {
  const places = councilFormPlaces(SETTINGS, [
    came(council("quad-table")),
    came(council("quad-table"), { chapter_id: "dr", label: null }),
    came(council(null)),
    came({ chapter_id: "dr", label: "quad-table" }, council("quad-table")),
    came(council("old-poster")),
    came(),
  ]);
  const count = (name: string) =>
    places.find((place) => place.name === name)?.count;

  it("counts each person once, on the first form they filled out", () => {
    expect(count("Quad table")).toBe(2);
    expect(count(WORDS.noCode)).toBe(1);
    // A chapter's own code of the same name isn't the council's.
    expect(count(WORDS.chapterForms)).toBe(1);
    expect(places.reduce((sum, place) => sum + place.count, 0)).toBe(6);
  });

  it("has a row for people with no form only while there are some", () => {
    expect(count(COUNCIL_RECRUITMENT_WORDS.noForm)).toBe(1);
    expect(
      councilFormPlaces(SETTINGS, [came(council(null))]).map(
        ({ name }) => name,
      ),
    ).toEqual([
      "Involvement fair",
      "Quad table",
      WORDS.noCode,
      WORDS.chapterForms,
    ]);
  });

  it("keeps a code nobody has used, and a removed one somebody has", () => {
    expect(count("Involvement fair")).toBe(0);
    expect(
      places.find((place) => place.name === "Old poster · Removed"),
    ).toMatchObject({
      count: 1,
      path: null,
      codeId: null,
    });
  });

  it("gives only the council's own links a code to show", () => {
    expect(
      places.filter((place) => place.path !== null).map((place) => place.path),
    ).toEqual([
      "/f/abc?src=involvement-fair",
      "/f/abc?src=quad-table",
      "/f/abc",
    ]);
  });
});

describe("why the form isn't taking sign-ups", () => {
  const standing = (over: object) =>
    councilFormStanding({ ...SETTINGS, ...over } as CouncilFormSettings, NOW);

  it("says nothing while it takes them", () => {
    expect(standing({})).toBeNull();
  });

  it("says the first thing that stops it", () => {
    const stopped = { form: { ...SETTINGS.form, is_open: false } };
    expect(standing({ ...stopped, approved: false })).toBe(WORDS.stopped);
    expect(standing({ approved: false, takes_signups: false })).toBe(
      WORDS.waiting,
    );
    expect(standing({ takes_signups: false })).toBe(WORDS.noSeason);
    expect(
      standing({ takes_signups: false, opens_at: "2027-01-18T15:00:00.000Z" }),
    ).toMatch(/^Sign-ups open .*January 18/);
    expect(standing({ chapters: 0 })).toBe(WORDS.noChapters);
  });

  it("names the chapters it can't list", () => {
    expect(councilFormLeftOff(SETTINGS)).toBeNull();
    expect(councilFormLeftOff({ left_off: ["Alpha Tau", "Beta Chi"] })).toBe(
      "Not on it: Alpha Tau and Beta Chi, where Recruitment is off",
    );
  });
});
