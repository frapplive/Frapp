import { describe, expect, it } from "vitest";
import {
  councilJobAnswer,
  councilJobMatches,
  councilPresidents,
  emailHref,
  NOBODY,
  officersOfChapter,
  officersOfJob,
  withCouncilJobAnswer,
  type ChapterCouncilMatches,
  type CouncilChapterOfficers,
} from "./council-officers";
import { optionMatchesSearch } from "./fuzzy-match";

const chapter = (id: string, name: string) => ({
  id,
  name,
  mark_text: null,
  color: "#3E7BD6",
});
type Person = CouncilChapterOfficers["jobs"][number]["people"][number];
const person = (over: Partial<Person>): Person => ({
  user_id: "u1",
  name: "Jordan Ellis",
  title: "President",
  email: "jordan@example.com",
  email_state: "shared",
  ...over,
});
const row = (
  id: string,
  name: string,
  state: CouncilChapterOfficers["jobs"][number]["state"],
  people: Person[] = [],
): CouncilChapterOfficers => ({
  chapter: chapter(id, name),
  jobs: [{ job: "President", state, people }],
});

describe("officersOfJob (#8921)", () => {
  it("lists who does the job, and copies only the emails they share", () => {
    const { people, gaps, emails } = officersOfJob(
      [
        row("a", "Alpha", "own", [person({})]),
        row("b", "Beta", "matched", [
          person({
            user_id: "u2",
            title: "Archon",
            email: null,
            email_state: "off",
          }),
          person({ user_id: "u3", email: null, email_state: "hidden" }),
        ]),
      ],
      "President",
    );
    expect(people.map(({ meta, email, shared }) => [meta, email, shared]))
      // The chapter's own word for the role, not the council's.
      .toEqual([
        ["Alpha · President", "jordan@example.com", true],
        ["Beta · Archon", "Email not shared", false],
        ["Beta · President", "Hidden by Apple", false],
      ]);
    expect(gaps).toEqual([]);
    expect(emails).toEqual({
      text: "jordan@example.com",
      count: 1,
      hidden: 1,
      missing: 0,
      off: 1,
    });
  });

  it("keeps a chapter with no one apart from one that hasn't matched it", () => {
    const { people, gaps } = officersOfJob(
      [
        row("a", "Alpha", "matched"),
        row("b", "Beta", "none"),
        row("c", "Gamma", "open"),
      ],
      "President",
    );
    expect(people).toEqual([]);
    expect(gaps.map((gap) => gap.line)).toEqual([
      "No one has this role",
      "They don't have this role",
      "Not matched yet",
    ]);
  });
});

const matches = (
  state: ChapterCouncilMatches["jobs"][number]["state"],
  role_ids: string[] = [],
): ChapterCouncilMatches => ({
  councils: [{ id: "c", name: "Interfraternity Council" }],
  school: { name: "RPI" },
  jobs: [{ job: "Recruitment chair", state, role_ids }],
  roles: [
    { id: "r1", name: "Rush Chair", people: ["Jordan Ellis"] },
    { id: "r2", name: "Rush Assistant", people: [] },
  ],
});
const only = (from: ChapterCouncilMatches) => councilJobMatches(from)[0]!;
const press = (from: ChapterCouncilMatches, value: string) =>
  councilJobAnswer(from.jobs[0]!, value);

describe("councilJobMatches (#8921)", () => {
  it("says who the council sees, or that nobody holds the role", () => {
    expect(only(matches("matched", ["r1"]))).toMatchObject({
      shown: "Rush Chair",
      people: "Jordan Ellis",
    });
    expect(only(matches("matched", ["r2"])).people).toBe(
      "No one has this role",
    );
    expect(only(matches("matched", ["r1", "r2"])).shown).toBe("2 roles");
  });

  it("keeps not answered apart from having nobody", () => {
    expect(only(matches("open")).shown).toBeNull();
    expect(only(matches("none")).shown).toBe("We don't have this");
  });

  it('keeps "We don\'t have this" on top, whatever is searched for', () => {
    const [first, ...rest] = only(matches("open")).options;
    expect(first?.label).toBe("We don't have this");
    expect(optionMatchesSearch(first!, "scholarship")).toBe(true);
    expect(
      rest.some((option) => optionMatchesSearch(option, "scholarship")),
    ).toBe(false);
  });

  it("holds the last role ticked", () => {
    const held = (from: ChapterCouncilMatches) =>
      only(from).options.map((option) => !!option.held);
    expect(held(matches("own", ["r1"]))).toEqual([false, true, false]);
    expect(held(matches("matched", ["r1", "r2"]))).toEqual([
      false,
      false,
      false,
    ]);
  });
});

describe("councilJobAnswer (#8921)", () => {
  it("swaps a role and having nobody for each other", () => {
    expect(press(matches("none"), "r1")).toMatchObject({
      role_ids: ["r1"],
      none: false,
    });
    expect(press(matches("matched", ["r1"]), NOBODY)).toMatchObject({
      role_ids: [],
      none: true,
    });
  });

  it("adds, takes away, and takes back having nobody", () => {
    expect(press(matches("own", ["r1"]), "r2").role_ids).toEqual(["r1", "r2"]);
    expect(press(matches("matched", ["r1", "r2"]), "r1").role_ids).toEqual([
      "r2",
    ]);
    expect(press(matches("none"), NOBODY)).toMatchObject({
      role_ids: [],
      none: false,
    });
  });

  it("draws the answer before it is saved", () => {
    const after = (value: string, from = matches("open")) =>
      withCouncilJobAnswer(from, press(from, value)).jobs[0];
    expect(after("r1")).toMatchObject({ state: "matched", role_ids: ["r1"] });
    expect(after(NOBODY)).toMatchObject({ state: "none", role_ids: [] });
    expect(after(NOBODY, matches("none"))).toMatchObject({ state: "open" });
  });
});

describe("one chapter's officers (#9148)", () => {
  const jordan = person({});
  const maya = person({
    user_id: "u2",
    name: "Maya Kim",
    title: "Archon Eponymos",
    email: null,
    email_state: "off",
  });
  const casey = person({ user_id: "u3", name: "Casey Lin", title: "Steward" });
  const job = (
    name: CouncilChapterOfficers["jobs"][number]["job"],
    state: CouncilChapterOfficers["jobs"][number]["state"],
    people: Person[] = [],
  ) => ({ job: name, state, people });
  const officers: CouncilChapterOfficers = {
    chapter: chapter("a", "Alpha"),
    jobs: [
      job("Exec board", "own", [jordan, maya, casey]),
      job("President", "own", [jordan]),
      job("Vice president", "open"),
      job("Treasurer", "matched", [jordan, maya]),
      job("Secretary", "open"),
      job("Social chair", "none"),
    ],
  };

  it("names each once, with every job they do, and exec board alone by its own title", () => {
    expect(
      officersOfChapter(officers).people.map(({ name, jobs }) => [name, jobs]),
    ).toEqual([
      ["Jordan Ellis", "President and Treasurer"],
      ["Maya Kim", "Treasurer"],
      ["Casey Lin", "Steward"],
    ]);
  });

  it("says why nobody does a job, a line for each reason", () => {
    expect(officersOfChapter(officers).gaps).toEqual([
      { line: "Not matched yet", jobs: "Vice president and Secretary" },
      { line: "They don't have this role", jobs: "Social chair" },
    ]);
  });

  it("misses the exec board only where it has nobody else either", () => {
    const board = { ...officers.jobs[0]!, job: "Exec board" as const };
    const alone = { ...board, state: "open" as const, people: [] };
    expect(
      officersOfChapter({ ...officers, jobs: [officers.jobs[0]!, alone] }).gaps,
    ).toEqual([]);
    expect(officersOfChapter({ ...officers, jobs: [alone] }).gaps).toEqual([
      { line: "Not matched yet", jobs: "Exec board" },
    ]);
  });

  it("knows each chapter's president, and leaves out one with none", () => {
    expect([
      ...councilPresidents([
        officers,
        row("b", "Beta", "matched", [jordan, casey]),
        row("c", "Gamma", "open"),
      ]),
    ]).toEqual([
      ["a", "Jordan Ellis"],
      ["b", "Jordan Ellis and Casey Lin"],
    ]);
  });

  it("writes to an address as it is, whatever is in it", () => {
    expect(emailHref(["a@example.com", "b?c&d@example.com"])).toBe(
      "mailto:a@example.com,b%3Fc%26d@example.com",
    );
  });
});
