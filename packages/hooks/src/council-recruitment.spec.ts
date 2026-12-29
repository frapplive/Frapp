import { describe, expect, it } from "vitest";
import {
  COUNCIL_DEFAULT_SORT,
  COUNCIL_NO_FILTERS,
  COUNCIL_OWN_FORM,
  councilChapterLine,
  councilChapterRows,
  councilChapterFacts,
  councilCandidateHead,
  councilChaptersById,
  councilCompare,
  councilDayGroups,
  councilExportRows,
  councilFormName,
  councilFormWhen,
  councilLivePicks,
  councilMarkedChapters,
  councilNextSort,
  councilPairsHere,
  councilPicked,
  councilRecruitmentFilter,
  councilRecruitmentFilterRows,
  councilRowMarks,
  councilRowSaid,
  councilSeasonBody,
  councilSeasonChanges,
  councilSeasonDraft,
  councilSeasonOpened,
  councilSeasonProblem,
  councilSeasonStanding,
  councilSorted,
  councilStats,
  type CouncilCandidate,
  type CouncilChapterCounts,
  type CouncilSeason,
} from "./council-recruitment";

/** A council's master list (#8788): what each line and number says. */
const NOW = new Date(2027, 0, 20, 12);
const day = (month: number, date: number, hour = 12) =>
  new Date(2027, month - 1, date, hour).toISOString();

function season(over: Partial<CouncilSeason> = {}): CouncilSeason {
  return {
    term: "Spring 2027",
    opens_at: day(1, 11, 0),
    closes_at: day(2, 19, 23),
    bid_window_opens_at: day(2, 1, 0),
    bid_window_closes_at: day(2, 12, 23),
    status: "open",
    ...over,
  } as CouncilSeason;
}

function chapter(id: string, name: string, interested = 0) {
  return {
    chapter_id: id,
    name,
    mark_text: null,
    color: "#2f8f5b",
    invited: false,
    interested,
    bids: 3,
    bids_out: 1,
    joined: 2,
  } as CouncilChapterCounts;
}

function candidate(
  id: string,
  first: string,
  over: Partial<CouncilCandidate> = {},
): CouncilCandidate {
  return {
    id,
    first_name: first,
    last_name: "Example",
    preferred_name: null,
    school_email: `${id}@example.edu`,
    class_year: 2030,
    email_verified: true,
    registered_at: day(1, 19),
    has_phone: true,
    forms: [{ chapter_id: "dr", label: null, filled_at: day(1, 19) }],
    chapter_ids: ["dr"],
    joined_chapter_ids: [],
    ...over,
  };
}

const CHAPTERS = [chapter("dr", "Delta Rho", 5), chapter("lm", "Lambda Mu", 9)];
const byId = councilChaptersById({ chapters: CHAPTERS });
const OWEN = candidate("owen", "Owen", {
  forms: [
    { chapter_id: null, label: "quad-table", filled_at: day(1, 20, 9) },
    { chapter_id: "lm", label: null, filled_at: day(1, 20, 10) },
  ],
  chapter_ids: ["dr", "lm"],
  registered_at: day(1, 20, 9),
});
const SAM = candidate("sam", "Sam", {
  class_year: 2029,
  joined_chapter_ids: ["dr"],
  registered_at: day(1, 12),
});
const ARI = candidate("ari", "Ari", { class_year: null });
const PEOPLE = [OWEN, SAM, ARI];

describe("the forms a candidate filled out", () => {
  it("names each form by whose it is, and a chapter that left as former", () => {
    expect(councilFormName(OWEN.forms[0]!, byId)).toBe("Council's form");
    expect(councilFormName(OWEN.forms[1]!, byId)).toBe("Lambda Mu's form");
    expect(councilFormName({ chapter_id: "gone" }, byId)).toBe(
      "Former chapter's form",
    );
  });

  it("says which code it came from, and when", () => {
    expect(councilFormWhen(OWEN.forms[0]!, NOW)).toMatch(
      /^Quad table · Today at 9:00/,
    );
    expect(councilFormWhen(SAM.forms[0]!, NOW)).not.toMatch(/Today/);
  });
});

describe("where the season stands", () => {
  it.each([
    ["before it opens", {}, new Date(2027, 0, 5), /^Opens January 11$/],
    ["before bids", {}, NOW, /^Bids from February 1$/],
    [
      "while bids are out",
      {},
      new Date(2027, 1, 5),
      /^Bids until February 12$/,
    ],
    ["after bids", {}, new Date(2027, 1, 14), /^Ends February 19$/],
    ["once over", {}, new Date(2027, 1, 22), /^Ended February 19$/],
    [
      "with no bid window",
      { bid_window_opens_at: null, bid_window_closes_at: null },
      NOW,
      /^Ends February 19$/,
    ],
  ])("%s", (_, over, now, line) => {
    expect(councilSeasonStanding(season(over), now)).toMatch(line);
  });

  it("says when it opened, only while it runs", () => {
    expect(councilSeasonOpened(season(), new Date(2027, 1, 5))).toBe(
      "Opened January 11",
    );
    expect(councilSeasonOpened(season(), new Date(2027, 0, 5))).toBeNull();
    expect(councilSeasonOpened(season(), new Date(2027, 1, 22))).toBeNull();
  });
});

describe("the season form", () => {
  const draft = {
    term: "Spring 2027",
    opens: "2027-01-11",
    bidsFrom: "2027-02-01",
    bidsUntil: "2027-02-12",
    closes: "2027-02-19",
  };

  it("holds Save until the dates make sense", () => {
    expect(councilSeasonProblem(draft)).toBeNull();
    expect(
      councilSeasonProblem({ ...draft, bidsFrom: null, bidsUntil: null }),
    ).toBeNull();
    for (const bad of [
      { term: "  " },
      { closes: null },
      { closes: "2027-01-10" },
      { bidsUntil: null },
      { bidsUntil: "2027-01-31" },
      { bidsUntil: "2027-02-20" },
    ]) {
      expect(councilSeasonProblem({ ...draft, ...bad })).not.toBeNull();
    }
  });

  it("sends whole days, and reads them back as the same days", () => {
    const body = councilSeasonBody(draft);
    expect(new Date(body.opens_at)).toEqual(new Date(2027, 0, 11));
    expect(new Date(body.closes_at)).toEqual(new Date(2027, 1, 19, 23, 59, 59));
    expect(councilSeasonDraft(season(body))).toEqual(draft);
  });

  it("sends only the dates that were changed", () => {
    expect(councilSeasonChanges(draft, draft)).toEqual({});
    const later = { ...draft, closes: "2027-02-26" };
    expect(councilSeasonChanges(later, draft)).toEqual({
      closes_at: councilSeasonBody(later).closes_at,
    });
  });
});

describe("the page's numbers", () => {
  const list = { season: season(), chapters: CHAPTERS, candidates: PEOPLE };

  it("says the week and the bids out while the season runs", () => {
    expect(councilStats(list, NOW).map((s) => `${s.value} ${s.label}`)).toEqual(
      ["3 signed up", "2 this week", "2 bids out", "1 joined"],
    );
  });

  it("says every bid once it has ended", () => {
    expect(
      councilStats(list, new Date(2027, 2, 1)).map(
        (s) => `${s.value} ${s.label}`,
      ),
    ).toEqual(["3 signed up", "6 bids", "1 joined"]);
  });
});

describe("finding someone", () => {
  const find = (picks = {}, query = "") =>
    councilRecruitmentFilter(
      PEOPLE,
      { ...COUNCIL_NO_FILTERS, ...picks },
      query,
    ).map((c) => c.id);

  it("filters by the form, the chapter, the class and who joined", () => {
    expect(find({ form: COUNCIL_OWN_FORM })).toEqual(["owen"]);
    expect(find({ form: "dr" })).toEqual(["sam", "ari"]);
    expect(find({ chapter: "lm" })).toEqual(["owen"]);
    expect(find({ classYear: "2029" })).toEqual(["sam"]);
    expect(find({ joined: "yes" })).toEqual(["sam"]);
    expect(find({ joined: "no" })).toEqual(["owen", "ari"]);
  });

  it("matches a name or the start of an email", () => {
    expect(find({}, "owen ex")).toEqual(["owen"]);
    expect(find({}, "sam@")).toEqual(["sam"]);
    expect(find({}, "nobody")).toEqual([]);
  });

  it("matches the name on a roster and the one they go by", () => {
    const will = candidate("will", "William", { preferred_name: "Will" });
    const ids = (query: string) =>
      councilRecruitmentFilter([will], COUNCIL_NO_FILTERS, query).length;
    expect([ids("william"), ids("will ex"), ids("bill")]).toEqual([1, 1, 0]);
  });

  it("offers only forms someone used, and drops a pick that is gone", () => {
    const list = { chapters: CHAPTERS, candidates: [SAM, ARI] };
    const rows = councilRecruitmentFilterRows({
      picks: COUNCIL_NO_FILTERS,
      onChange: () => undefined,
      list,
    });
    expect(
      rows.find((r) => r.key === "form")!.options.map((o) => o.label),
    ).toEqual(["Any form", "Delta Rho's form"]);
    expect(
      councilLivePicks(
        { ...COUNCIL_NO_FILTERS, form: COUNCIL_OWN_FORM, chapter: "left" },
        list,
      ),
    ).toEqual(COUNCIL_NO_FILTERS);
  });

  it("opens newest first, and a second press on a column turns it", () => {
    const order = (sort = COUNCIL_DEFAULT_SORT) =>
      councilSorted(PEOPLE, sort).map((c) => c.id);
    expect(order()).toEqual(["owen", "ari", "sam"]);
    const byName = councilNextSort(COUNCIL_DEFAULT_SORT, "name");
    expect(order(byName)).toEqual(["ari", "owen", "sam"]);
    expect(order(councilNextSort(byName, "name"))).toEqual([
      "sam",
      "owen",
      "ari",
    ]);
  });

  it("lists the most picked chapter first", () => {
    expect(councilChapterRows(CHAPTERS).map((c) => c.name)).toEqual([
      "Lambda Mu",
      "Delta Rho",
    ]);
    expect(councilChapterRows(CHAPTERS, "del")).toHaveLength(1);
  });

  it("leads an ended season with who joined", () => {
    const joined = [
      { ...CHAPTERS[0]!, joined: 6 },
      { ...CHAPTERS[1]!, joined: 1 },
    ];
    expect(
      councilChapterRows(joined, "", true).map((c) => c.chapter_id),
    ).toEqual(["dr", "lm"]);
    const order = (ended: boolean) =>
      councilPicked([OWEN, ARI, SAM], "dr", ended).map((c) => c.id);
    expect(order(false)).toEqual(["owen", "ari", "sam"]);
    expect(order(true)).toEqual(["sam", "owen", "ari"]);
  });

  it("says a chapter's bids that are out, then every bid once it has ended", () => {
    const facts = (ended: boolean) =>
      councilChapterFacts(CHAPTERS[0]!, ended).map((f) => [f.label, f.value]);
    expect(facts(false)).toEqual([
      ["Interested", "5"],
      ["Bids out", "1"],
      ["Joined", "2"],
    ]);
    expect(facts(true)[1]).toEqual(["Bids", "3"]);
  });

  it("counts no bids for a chapter that is only invited (#9071)", () => {
    const invited = { ...CHAPTERS[0]!, invited: true, interested: 4 };
    for (const ended of [false, true]) {
      expect(councilChapterFacts(invited, ended)).toEqual([
        { label: "Interested", value: "4" },
      ]);
      expect(councilChapterLine(invited, ended)).toBe("4 interested");
    }
  });
});

describe("the list by the day people signed up", () => {
  const signed = (id: string, month: number, date: number) =>
    candidate(id, id, { registered_at: day(month, date) });
  const list = [
    signed("a", 1, 20),
    signed("b", 1, 19),
    signed("c", 1, 19),
    signed("d", 1, 18),
    signed("e", 1, 14),
    signed("f", 1, 13),
  ];
  const groups = (over = {}) =>
    councilDayGroups(list, { sort: COUNCIL_DEFAULT_SORT, now: NOW, ...over });
  const said = (over = {}) =>
    groups(over).map((g) => [g.title, g.count, g.candidates.length]);

  it("is under Today, Yesterday, This week and Earlier", () => {
    expect(said()).toEqual([
      ["Today", 1, 1],
      ["Yesterday", 2, 2],
      ["This week", 2, 2],
      ["Earlier", 1, 1],
    ]);
  });

  it("counts everyone in a day, drawn yet or not", () => {
    expect(said({ drawn: 2 })).toEqual([
      ["Today", 1, 1],
      ["Yesterday", 2, 1],
    ]);
  });

  it("is one list in any other order", () => {
    for (const sort of [
      { key: "name", dir: "asc" },
      { key: "signed_up", dir: "asc" },
    ])
      expect(said({ sort })).toEqual([[null, 6, 6]]);
    expect(councilDayGroups([], { sort: COUNCIL_DEFAULT_SORT })).toEqual([]);
  });
});

describe("the chapters someone picked", () => {
  it("draws a chapter that left by no color, named as former", () => {
    expect(councilMarkedChapters(["dr", "gone"], byId)).toEqual([
      {
        chapter_id: "dr",
        name: "Delta Rho",
        mark_text: null,
        color: "#2f8f5b",
      },
      {
        chapter_id: "gone",
        name: "Former chapter",
        mark_text: null,
        color: null,
      },
    ]);
  });

  it("ends a row with the one they joined, else their picks, and says them", () => {
    const both = { ...OWEN, joined_chapter_ids: ["lm"] };
    const names = (c: CouncilCandidate) =>
      councilRowMarks(c, byId).marks.map((mark) => mark.name);
    expect(names(OWEN)).toEqual(["Delta Rho", "Lambda Mu"]);
    expect(names(both)).toEqual(["Lambda Mu"]);
    expect(councilRowSaid(OWEN, byId)).toBe(
      "Owen Example, Class of 2030, Delta Rho, Lambda Mu",
    );
    expect(councilRowSaid(both, byId)).toBe(
      "Owen Example, Class of 2030, Joined: Lambda Mu",
    );
    // On a chapter's own page, only whether they joined that one.
    expect(councilRowSaid(both, byId, "lm")).toMatch(/, Joined$/);
    expect(councilRowSaid(both, byId, "dr")).toBe(
      "Owen Example, Class of 2030",
    );
  });

  it("says who they are on their own card", () => {
    expect(councilCandidateHead(OWEN, NOW)).toEqual({
      name: "Owen Example",
      initials: "OE",
      by: "Class of 2030",
      stands: "Signed up today",
    });
    expect(councilCandidateHead(SAM, NOW).stands).toMatch(/ · Joined$/);
    expect(councilCandidateHead(ARI, NOW).by).toBeNull();
  });
});

describe("two sign-ups that look like one person", () => {
  const person = (c: CouncilCandidate) => ({
    id: c.id,
    first_name: c.first_name,
    last_name: c.last_name,
    preferred_name: null,
    school_email: c.school_email,
    class_year: c.class_year,
  });

  it("offers a pair only when both are on the season shown", () => {
    const both = { a: person(OWEN), b: person(SAM) } as never;
    const old = {
      a: person(OWEN),
      b: person(candidate("last-fall", "Owen")),
    } as never;
    expect(councilPairsHere([both, old], { candidates: PEOPLE })).toEqual([
      both,
    ]);
  });

  it("keeps whoever signed up first, and marks what merging drops", () => {
    const shown = councilCompare(
      { a: person(OWEN), b: person(SAM) } as never,
      { candidates: PEOPLE, chapters: CHAPTERS },
      NOW,
    );
    expect(shown.stays.id).toBe("sam");
    expect(shown.goes.id).toBe("owen");
    const dropped = shown.rows.flatMap((row) =>
      row.cells.filter((cell) => !cell.kept).map((cell) => cell.text),
    );
    expect(dropped).toEqual([OWEN.school_email, "2030"]);
  });
});

describe("the downloaded list", () => {
  it("has a row a person, with their forms and chapters in words", () => {
    const [row] = councilExportRows([OWEN], byId, NOW);
    expect(row).toMatchObject({
      Name: "Owen Example",
      "Legal name": "Owen Example",
      Email: "owen@example.edu",
      Class: "2030",
      Forms: "Council's form; Lambda Mu's form",
      "Chapters picked": "Delta Rho; Lambda Mu",
      Joined: "",
    });
  });
});
