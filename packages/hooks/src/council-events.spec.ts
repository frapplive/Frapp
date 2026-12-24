import { describe, expect, it } from "vitest";
import {
  councilEventPollMs,
  checkCouncilEvent,
  COUNCIL_EVENT_WORDS as WORDS,
  councilChaptersPicked,
  councilChaptersPressed,
  councilChapterStandingAt,
  councilCheckInOffered,
  councilEventAsk,
  councilEventChapterGroups,
  councilEventDraftOf,
  councilEventFacts,
  councilEventMonths,
  councilEventTotal,
  councilEventUnmet,
  councilRoleOffers,
  councilSemester,
  councilSheetRows,
  newCouncilEventDraft,
  type CouncilEventDetail,
  type CouncilEventRow,
} from "./council-events";

const NOW = new Date(2027, 1, 2, 19, 30);
const at = (month: number, day: number, hour = 19, year = 2027) =>
  new Date(year, month - 1, day, hour).toISOString();

const row = (over: Partial<CouncilEventRow> = {}): CouncilEventRow =>
  ({
    id: "e1",
    name: "Hazing prevention",
    description: null,
    location: "Union 214",
    starts_at: at(2, 2, 19),
    ends_at: at(2, 2, 21),
    chapter_ids: null,
    need_kind: "number",
    need_value: 8,
    need_roles: [],
    check_in_open: true,
    check_in_used: true,
    ...over,
  }) as CouncilEventRow;

const chapter = (name: string, here: number, needed = 8) => ({
  id: name,
  name,
  mark_text: null,
  needed,
  here,
  people: here,
});
const detail = (
  chapters: ReturnType<typeof chapter>[],
  over: Partial<CouncilEventRow> = {},
) =>
  ({
    ...row(over),
    chapters,
    people: chapters.reduce((sum, each) => sum + each.people, 0),
  }) as CouncilEventDetail;

describe("what a council event asks (#8909)", () => {
  it("says each kind at the end of its row and on its page", () => {
    expect(councilEventAsk(row())).toBe("8 each");
    expect(councilEventFacts(row())).toBe("Union 214 · 8 from each chapter");
    const percent = row({ need_kind: "percent", need_value: 80 });
    expect(councilEventAsk(percent)).toBe("80%");
    expect(councilEventFacts(percent)).toBe("Union 214 · 80% of each chapter");
    const roles = row({
      need_kind: "roles",
      need_value: null,
      need_roles: ["President", "Risk manager", "Social chair"],
      location: null,
    });
    expect(councilEventAsk(roles)).toBe("3 roles");
    expect(councilEventFacts(roles)).toBe(
      "President, Risk manager and Social chair",
    );
    expect(councilEventAsk(row({ need_kind: "anyone" }))).toBeNull();
    expect(councilEventAsk(row({ chapter_ids: [] }))).toBe("Council only");
  });
});

describe("the council's calendar by month", () => {
  const events = [
    row({ id: "apr", starts_at: at(4, 9), ends_at: at(4, 9, 20) }),
    row({ id: "now" }),
    row({ id: "feb", starts_at: at(2, 20), ends_at: at(2, 20, 20) }),
    row({ id: "jan", starts_at: at(1, 9), ends_at: at(1, 9, 20) }),
    row({
      id: "dec",
      starts_at: at(12, 9, 19, 2026),
      ends_at: at(12, 9, 20, 2026),
    }),
  ];
  const drawn = (view: "upcoming" | "past") =>
    councilEventMonths(events, view, NOW).map((month) => [
      month.title,
      month.events.map((event) => event.id),
    ]);

  it("puts what is under way with what is ahead, soonest first", () => {
    expect(drawn("upcoming")).toEqual([
      ["February", ["now", "feb"]],
      ["April", ["apr"]],
    ]);
  });

  it("puts the past newest first, with another year's month saying its year", () => {
    expect(drawn("past")).toEqual([
      ["January", ["jan"]],
      ["December 2026", ["dec"]],
    ]);
  });
});

describe("how a chapter stands", () => {
  it("is open until the event is over, then short or full", () => {
    const running = row();
    expect(councilChapterStandingAt(chapter("A", 3), running, NOW)).toBe(
      "open",
    );
    expect(councilChapterStandingAt(chapter("A", 8), running, NOW)).toBe(
      "full",
    );
    const over = row({ ends_at: at(2, 2, 18), check_in_open: false });
    expect(councilChapterStandingAt(chapter("A", 3), over, NOW)).toBe("short");
  });

  it("blames nobody when check-in never opened or nothing was asked", () => {
    const unused = row({
      ends_at: at(2, 2, 18),
      check_in_open: false,
      check_in_used: false,
    });
    expect(councilChapterStandingAt(chapter("A", 0), unused, NOW)).toBeNull();
    expect(councilChapterStandingAt(chapter("A", 5, 0), row(), NOW)).toBeNull();
  });

  it("stays open past the end while people still check in", () => {
    const late = row({ ends_at: at(2, 2, 18), check_in_open: true });
    expect(councilChapterStandingAt(chapter("A", 3), late, NOW)).toBe("open");
  });

  it("keeps full chapters last while it runs, and splits them once over", () => {
    const chapters = [
      chapter("Beta", 8),
      chapter("Alpha", 9),
      chapter("Chi", 2),
    ];
    const names = (event: CouncilEventDetail) =>
      councilEventChapterGroups(event, NOW).map((group) => [
        group.title,
        group.chapters.map((each) => each.name),
      ]);
    expect(names(detail(chapters))).toEqual([
      ["Chapters", ["Chi", "Alpha", "Beta"]],
    ]);
    expect(
      names(detail(chapters, { ends_at: at(2, 2, 18), check_in_open: false })),
    ).toEqual([
      ["Short", ["Chi"]],
      ["Full", ["Alpha", "Beta"]],
    ]);
  });

  it("never lets a chapter that sent extra cover for one that is short", () => {
    expect(
      councilEventTotal(detail([chapter("Beta", 20), chapter("Chi", 2)])),
    ).toEqual({ needed: 16, here: 10 });
  });

  it("counts a semester by the events that asked for someone", () => {
    const events = [
      { id: "a", name: "A", starts_at: at(1, 1), needed: 8, here: 8 },
      { id: "b", name: "B", starts_at: at(1, 2), needed: 8, here: 3 },
      { id: "c", name: "C", starts_at: at(1, 3), needed: 0, here: 3 },
    ];
    expect(councilSemester({ people: [], semester: events })).toMatchObject({
      full: 1,
      events: [{ id: "a" }, { id: "b" }],
    });
    expect(councilSemester({ people: [], semester: [] })).toBeNull();
  });

  it("reads an open page often while people check in, and in time for the start", () => {
    const minute = 60_000;
    const start = Date.parse("2027-02-02T19:00:00.000Z");
    const event = {
      starts_at: new Date(start).toISOString(),
      ends_at: new Date(start + 60 * minute).toISOString(),
      check_in_open: false,
    };
    const at = (minutes: number) =>
      councilEventPollMs(event, start + minutes * minute);
    expect(councilEventPollMs({ ...event, check_in_open: true }, start)).toBe(
      5_000,
    );
    expect(at(0)).toBe(20_000);
    expect(at(-90)).toBe(30 * minute);
    expect(at(-60 * 24 * 60)).toBe(60 * minute);
    expect(at(60 * 24)).toBe(false);
    expect(councilEventPollMs(undefined, start)).toBe(false);
  });

  it("offers check-in for a while after the end, for a code shown last", () => {
    const ended = row({ ends_at: at(2, 2, 18), check_in_open: false });
    expect(councilCheckInOffered(ended, NOW)).toBe(true);
    const yesterday = row({ ends_at: at(2, 1, 18), check_in_open: false });
    expect(councilCheckInOffered(yesterday, NOW)).toBe(false);
  });
});

describe("the download", () => {
  it("is one row a person, by chapter and then by when they came", () => {
    const person = (name: string, chapterId: string, hour: number) => ({
      id: name,
      chapter_id: chapterId,
      name,
      roles: name === "Ana" ? ["President"] : [],
      typed: name === "Cy",
      checked_in_at: at(2, 2, hour),
    });
    const rows = councilSheetRows(
      [
        person("Cy", "Beta", 20),
        person("Bo", "Beta", 19),
        person("Ana", "Alpha", 21),
      ],
      detail([chapter("Beta", 2), chapter("Alpha", 1)]),
    );
    expect(rows.map((each) => [each.Chapter, each.Name])).toEqual([
      ["Alpha", "Ana"],
      ["Beta", "Bo"],
      ["Beta", "Cy"],
    ]);
    expect(rows[0]).toMatchObject({ Role: "President", Typed: "" });
    expect(rows[2]).toMatchObject({ Typed: "Yes" });
  });
});

describe("the event form", () => {
  const draft = {
    ...newCouncilEventDraft(NOW),
    name: " Round table ",
    date: "2027-02-09",
    endDate: "2027-02-09",
    startTime: "18:00",
    endTime: "19:00",
  };

  it("waits for a name, then for whatever the ask is missing", () => {
    expect(councilEventUnmet({ ...draft, name: " " })).not.toBeNull();
    expect(councilEventUnmet(draft)).toBeNull();
    expect(councilEventUnmet({ ...draft, needKind: "number" })).toBe(
      WORDS.numberNeeded,
    );
    expect(
      councilEventUnmet({ ...draft, needKind: "percent", percent: "120" }),
    ).toBe(WORDS.percentNeeded);
    expect(councilEventUnmet({ ...draft, needKind: "roles" })).toBe(
      WORDS.roleNeeded,
    );
  });

  it("asks nothing of a council's own meeting, whatever was typed before", () => {
    const own = { ...draft, chapterIds: [], needKind: "number" as const };
    expect(councilEventUnmet(own)).toBeNull();
    expect(checkCouncilEvent(own, NOW)).toMatchObject({
      ok: true,
      body: { chapter_ids: [], need_kind: "anyone", need_value: null },
    });
  });

  it("sends one ask, not what an earlier kind left behind", () => {
    expect(
      checkCouncilEvent(
        { ...draft, needKind: "percent", percent: "80", number: "8" },
        NOW,
      ),
    ).toMatchObject({
      ok: true,
      body: {
        name: "Round table",
        need_kind: "percent",
        need_value: 80,
        need_roles: [],
      },
    });
  });

  it("refuses an end before the start, and a new event in the past", () => {
    expect(checkCouncilEvent({ ...draft, endTime: "17:00" }, NOW).ok).toBe(
      false,
    );
    const past = { ...draft, date: "2027-01-09", endDate: "2027-01-09" };
    expect(checkCouncilEvent(past, NOW).ok).toBe(false);
    // Editing one that has started is allowed.
    expect(checkCouncilEvent(past, null).ok).toBe(true);
  });

  it("opens Edit on what the event says", () => {
    const event = row();
    const opened = councilEventDraftOf(event);
    expect(opened).toMatchObject({ needKind: "number", number: "8" });
    expect(checkCouncilEvent(opened, null)).toMatchObject({
      ok: true,
      body: { starts_at: event.starts_at, ends_at: event.ends_at },
    });
  });

  it("picks chapters: one narrows everyone, the last one off asks everyone", () => {
    expect(councilChaptersPressed(null, "a")).toEqual(["a"]);
    expect(councilChaptersPressed(["a"], "b")).toEqual(["a", "b"]);
    expect(councilChaptersPressed(["a"], "a")).toBeNull();
    expect(councilChaptersPressed(["a"], "none")).toEqual([]);
    expect(councilChaptersPressed([], "all")).toBeNull();
    expect(councilChaptersPicked(null, 23)).toBe("All 23 chapters");
    expect(councilChaptersPicked([], 23)).toBe("Council only");
    expect(councilChaptersPicked(["a"], 23)).toBe("1 chapter");
  });

  it("offers a typed role once, whatever its case", () => {
    expect(councilRoleOffers([], "risk")).toEqual(["Risk manager", "risk"]);
    expect(councilRoleOffers([], "risk manager")).toEqual(["Risk manager"]);
    expect(councilRoleOffers(["Risk manager"], "RISK MANAGER")).toEqual([]);
  });
});
