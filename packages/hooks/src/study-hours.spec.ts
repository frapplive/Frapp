import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { STUDY_TIMER_MAX_MINUTES } from "@repo/validation";
import {
  EMPTY_STUDY_DRAFT,
  STUDY_HOURS_WORDS as WORDS,
  canManageStudyHours,
  findStudyCandidates,
  myStudyRows,
  owedWords,
  stepStudyWeek,
  studyAddLabel,
  studyClock,
  studyDraftBody,
  studyDraftFor,
  studyDraftMinutes,
  studyDraftUnmet,
  studyHoursTyped,
  studyOwedRows,
  studyPersonWeeks,
  studyPickGroups,
  studyProgress,
  studySince,
  studyTimerFull,
  studyTimerSeconds,
  studyTotals,
  studyWaysLine,
  studyWeekLabel,
  thisStudyWeek,
  toggleStudyGroup,
  type StudyCandidate,
  type StudyHoursDraft,
  type StudyOwed,
  type StudySemesterRead,
  type StudySessionEntry,
  type StudyWeekRead,
} from "./study-hours";

/**
 * Study hours' words, lines and form (#8758), which web and the phone both
 * draw. January 2027's Sundays are the 3rd, 10th, 17th, 24th and 31st. Every
 * time is built from local parts, so no time zone moves a day.
 */

const at = (day: number, hour: number, minute = 0) =>
  new Date(2027, 0, day, hour, minute).toISOString();
/** Wednesday, January 20. */
const NOW = new Date(2027, 0, 20, 12);

const weekly = (minutes: number, done: number): StudyOwed => ({
  kind: "weekly",
  minutes,
  due_on: null,
  done_minutes: done,
});
const once = (minutes: number, done: number, due: string): StudyOwed => ({
  kind: "once",
  minutes,
  due_on: due,
  done_minutes: done,
});

const hosted = (over: Partial<StudySessionEntry> = {}): StudySessionEntry => ({
  kind: "hosted",
  id: "mark-1",
  event_id: "event-1",
  name: "Study session",
  location: "Main library",
  starts_at: at(18, 19),
  ends_at: at(18, 21),
  minutes: 120,
  marked_by_name: "Tess Vaughn",
  removable: false,
  ...over,
});
const alone = (over: Partial<StudySessionEntry> = {}): StudySessionEntry => ({
  kind: "alone",
  id: "timer-1",
  event_id: null,
  name: null,
  location: null,
  starts_at: at(19, 16, 10),
  ends_at: at(19, 17, 2),
  minutes: 52,
  marked_by_name: null,
  removable: true,
  ...over,
});

describe("what someone owes, and how far along they are", () => {
  it("rounds down, so nobody who is short looks done", () => {
    expect(studyProgress(weekly(180, 112))).toEqual({
      figure: "1.8",
      of: "of 3 hours",
      share: 112 / 180,
      met: false,
      spoken: "1.8 of 3 hours",
    });
    expect(studyProgress(weekly(180, 179))).toMatchObject({
      spoken: "2.9 of 3 hours",
      met: false,
    });
  });

  it("is met at the amount owed, and more than it fills the bar and no more", () => {
    expect(studyProgress(weekly(180, 180))).toMatchObject({
      spoken: "3 of 3 hours",
      share: 1,
      met: true,
    });
    expect(studyProgress(weekly(60, 400))).toMatchObject({
      spoken: "6.6 of 1 hour",
      share: 1,
      met: true,
    });
    expect(studyProgress(weekly(90, 0))).toMatchObject({
      spoken: "0 of 1.5 hours",
      share: 0,
      met: false,
    });
  });

  it.each([15, 75, 100])(
    "never reads short for someone who has done all %i minutes",
    (minutes) => {
      const { met, figure, of } = studyProgress(weekly(minutes, minutes));
      expect(met).toBe(true);
      const owes = Number(/[\d.]+/.exec(of)![0]);
      expect(Number(figure)).toBeGreaterThanOrEqual(owes);
    },
  );

  it("names what is taken off as one hour or as several", () => {
    expect(
      ["1 hour", "1 minute", "52 minutes", "1 hour 5 minutes"].map((length) =>
        WORDS.takeOffThese(length),
      ),
    ).toEqual([
      "Take off this hour",
      "Take off this minute",
      "Take off these 52 minutes",
      "Take off these 1 hour 5 minutes",
    ]);
  });

  it("says every week, or the day it is due", () => {
    expect(owedWords(weekly(180, 0), NOW)).toBe("3 hours every week");
    expect(owedWords(weekly(60, 0), NOW)).toBe("1 hour every week");
    expect(owedWords(once(360, 0, "2027-01-31"), NOW)).toBe(
      "6 hours by Sunday, January 31",
    );
    // Next January is plain in December; a day over half a year off isn't.
    expect(owedWords(once(90, 0, "2027-01-31"), new Date(2026, 11, 20))).toBe(
      "1.5 hours by Sunday, January 31",
    );
    expect(owedWords(once(90, 0, "2027-08-31"), new Date(2026, 11, 20))).toBe(
      "1.5 hours by Tuesday, August 31, 2027",
    );
  });
});

describe("the member's own list", () => {
  it("says a solo stretch as their own time and a session by its place", () => {
    const rows = myStudyRows({ sessions: [alone(), hosted()] }, NOW);
    expect(rows).toEqual([
      {
        id: "timer-1",
        alone: true,
        eventId: null,
        title: "Your own time",
        day: { date: "19", month: "Jan" },
        meta: "52 minutes",
        length: "52 minutes",
        spoken: "Your own time, Tuesday, January 19, 52 minutes",
        removable: true,
      },
      {
        id: "mark-1",
        alone: false,
        eventId: "event-1",
        title: "Main library",
        day: { date: "18", month: "Jan" },
        meta: "2 hours",
        length: "2 hours",
        spoken: "Main library, Monday, January 18, 2 hours",
        removable: false,
      },
    ]);
  });

  it("can't be taken off once it earned points, as the old timer's did", () => {
    const [row] = myStudyRows({ sessions: [alone({ removable: false })] }, NOW);
    expect(row).toMatchObject({ alone: true, removable: false });
  });

  it("names a session with no place by its event, never blank", () => {
    const titles = myStudyRows(
      {
        sessions: [
          hosted({ location: "  " }),
          hosted({ location: null, name: null }),
        ],
      },
      NOW,
    ).map((row) => row.title);
    expect(titles).toEqual(["Study session", "Study hours"]);
  });
});

describe("weeks", () => {
  it("start on the Sunday, on the Sunday and the Saturday alike", () => {
    expect(thisStudyWeek(new Date(2027, 0, 17, 0, 0))).toBe("2027-01-17");
    expect(thisStudyWeek(NOW)).toBe("2027-01-17");
    expect(thisStudyWeek(new Date(2027, 0, 23, 23, 59))).toBe("2027-01-17");
    expect(thisStudyWeek(new Date(2027, 0, 24, 0, 0))).toBe("2027-01-24");
  });

  it("step by whole weeks across a month and a clock change", () => {
    expect(stepStudyWeek("2027-01-31", 1)).toBe("2027-02-07");
    expect(stepStudyWeek("2027-01-03", -1)).toBe("2026-12-27");
    // US clocks go forward on Sunday, March 14, 2027.
    expect(stepStudyWeek("2027-03-14", 1)).toBe("2027-03-21");
    expect(stepStudyWeek("2027-03-14", -1)).toBe("2027-03-07");
  });

  it("are named by their days, with the year only when it isn't this one", () => {
    expect(studyWeekLabel("2027-01-17", NOW)).toBe("This week");
    expect(studyWeekLabel("2027-01-10", NOW)).toBe("January 10 to 16");
    expect(studyWeekLabel("2027-01-31", new Date(2027, 1, 10))).toBe(
      "January 31 to February 6",
    );
    expect(studyWeekLabel("2026-11-29", NOW)).toBe(
      "November 29 to December 5, 2026",
    );
    // It ended this year.
    expect(studyWeekLabel("2026-12-27", NOW)).toBe("December 27 to January 2");
  });
});

describe("who owes hours, one week", () => {
  const member = (
    id: string,
    owed: StudyOwed,
    sessions: StudySessionEntry[] = [],
  ): StudyWeekRead["members"][number] => ({
    user_id: id,
    display_name: id,
    avatar_url: null,
    owed,
    sessions,
  });

  it("splits short from done, whoever is furthest off first", () => {
    const read: StudyWeekRead = {
      week_start: "2027-01-17",
      members: [
        member("Amy", weekly(180, 170)),
        member("Ben", weekly(180, 180)),
        member("Cal", weekly(120, 0)),
        member("Dov", weekly(120, 60)),
        member("Eli", weekly(120, 0)),
        member("Fen", weekly(60, 90)),
      ],
    };
    const { short, done, total } = studyOwedRows(read, NOW);
    // Cal and Eli are as far off as each other, so they keep the read's order.
    expect(short.map((row) => row.name)).toEqual(["Cal", "Eli", "Dov", "Amy"]);
    expect(done.map((row) => row.name)).toEqual(["Ben", "Fen"]);
    expect(total).toBe(6);
  });

  it("says how someone got their hours, or the day hours owed once are due", () => {
    const { short } = studyOwedRows(
      {
        week_start: "2027-01-17",
        members: [
          member("Amy", weekly(180, 0)),
          member("Ben", weekly(180, 52), [alone()]),
          member("Cal", once(600, 120, "2027-01-31"), [hosted()]),
        ],
      },
      NOW,
    );
    expect(short.map((row) => [row.name, row.under])).toEqual([
      ["Amy", "Nothing yet"],
      ["Cal", "By Sunday, January 31"],
      ["Ben", "Alone"],
    ]);
  });
});

describe("studyWaysLine", () => {
  const on = (day: number) => hosted({ id: `m${day}`, starts_at: at(day, 19) });
  const solo = (day: number) =>
    alone({ id: `t${day}`, starts_at: at(day, 15) });

  it("names the days a host marked them, in the week's order", () => {
    expect(studyWaysLine([on(18)])).toBe("Monday");
    // The read is newest first.
    expect(studyWaysLine([on(20), on(18)])).toBe("Monday and Wednesday");
    expect(studyWaysLine([on(21), on(20), on(18)])).toBe(
      "Monday, Wednesday and Thursday",
    );
    // Twice on one day is that day.
    expect(
      studyWaysLine([on(18), hosted({ id: "m2", starts_at: at(18, 9) })]),
    ).toBe("Monday");
  });

  it("counts the times they studied alone", () => {
    expect(studyWaysLine([solo(18)])).toBe("Alone");
    expect(studyWaysLine([solo(18), solo(19)])).toBe("Alone, twice");
    expect(studyWaysLine([solo(18), solo(19), solo(20)])).toBe(
      "Alone, 3 times",
    );
  });

  it("says both, and nothing yet", () => {
    expect(studyWaysLine([solo(19), on(18)])).toBe("Monday, and alone");
    expect(studyWaysLine([solo(19), on(20), on(18)])).toBe(
      "Monday and Wednesday, and alone",
    );
    expect(studyWaysLine([])).toBe("Nothing yet");
  });
});

describe("one person, week by week", () => {
  const person = {
    weeks: [
      {
        week_start: "2027-01-17",
        minutes: 172,
        owed: weekly(180, 172),
        sessions: [alone(), hosted()],
      },
      {
        week_start: "2027-01-10",
        minutes: 60,
        owed: null,
        sessions: [
          hosted({ id: "mark-0", starts_at: at(12, 19), marked_by_name: null }),
        ],
      },
    ],
  };

  it("says when a solo one ran and who marked the rest, with the date", () => {
    const weeks = studyPersonWeeks(person, { now: NOW });
    expect(weeks.map((week) => week.label)).toEqual([
      "This week",
      "January 10 to 16",
    ]);
    expect(weeks[0]!.progress?.spoken).toBe("2.8 of 3 hours");
    expect(weeks[0]!.rows.map((row) => [row.title, row.meta])).toEqual([
      [
        "On their own",
        expect.stringMatching(/^Tuesday, January 19 · 4:10 – 5:02\sPM$/),
      ],
      ["Main library", "Monday, January 18 · Marked by Tess Vaughn"],
    ]);
    // A week they owed nothing in says its time alone.
    expect(weeks[1]!.progress).toBeNull();
    expect(weeks[1]!.length).toBe("1 hour");
    expect(weeks[1]!.rows[0]!.meta).toBe("Tuesday, January 12");
  });

  it("drops the date to the weekday where the week's heading names it", () => {
    const [week] = studyPersonWeeks(person, { brief: true, now: NOW });
    expect(week!.rows.map((row) => row.meta)).toEqual([
      expect.stringMatching(/^Tuesday · 4:10 – 5:02\sPM$/),
      "Monday · By Tess Vaughn",
    ]);
  });
});

describe("the semester's totals", () => {
  const read = (over: Partial<StudySemesterRead> = {}): StudySemesterRead => ({
    id: null,
    label: null,
    hosted_sessions: 27,
    people: 41,
    minutes: 29_190,
    members: [
      {
        user_id: "u1",
        display_name: "Amy Long",
        avatar_url: null,
        sessions: 14,
        minutes: 1_110,
      },
      {
        user_id: "u2",
        display_name: "Ben Hart",
        avatar_url: null,
        sessions: 1,
        minutes: 60,
      },
      {
        user_id: "u3",
        display_name: "Cal Reyes",
        avatar_url: null,
        sessions: 0,
        minutes: 0,
      },
    ],
    past: [
      { id: "fall", label: "Fall 2026" },
      { id: "spring", label: "Spring 2026" },
    ],
    ...over,
  });

  it("says the chapter's line, and each member's", () => {
    const totals = studyTotals(read());
    expect(totals.label).toBe("This semester");
    expect(totals.line).toBe("27 sessions · 41 people · 486.5 hours");
    expect(totals.rows.map((row) => row.spoken)).toEqual([
      "Amy Long, 14 sessions, 18.5 hours",
      "Ben Hart, 1 session, 1 hour",
      "Cal Reyes, 0 sessions, 0 hours",
    ]);
  });

  it("says one of each as one", () => {
    expect(
      studyTotals(read({ hosted_sessions: 1, people: 1, minutes: 60 })).line,
    ).toBe("1 session · 1 person · 1 hour");
  });

  it("says one hour wherever the figure reads 1", () => {
    // 63 minutes rounds down to 1.
    const { line } = studyTotals(read({ minutes: 63 }));
    expect(line).toMatch(/ · 1 hour$/);
  });

  it("steps back to the oldest and forward to now, and past neither", () => {
    expect(studyTotals(read())).toMatchObject({
      previous: "fall",
      next: undefined,
    });
    // `null` is the semester running now, which is somewhere to go.
    expect(studyTotals(read({ id: "fall", label: "Fall 2026" }))).toMatchObject(
      { label: "Fall 2026", previous: "spring", next: null },
    );
    expect(
      studyTotals(read({ id: "spring", label: "Spring 2026" })),
    ).toMatchObject({ previous: undefined, next: "fall" });
    // A first semester has nowhere to step.
    expect(studyTotals(read({ past: [] }))).toMatchObject({
      previous: undefined,
      next: undefined,
    });
  });
});

describe("how many hours, as it is typed", () => {
  it.each([
    ["1", "1"],
    ["1.", "1."],
    ["1.5", "1.5"],
    ["1.255", "1.25"],
    [".5", ".5"],
    ["1.2.5", "1.25"],
    ["abc", ""],
    ["12 hours", "12"],
    ["", ""],
  ])("keeps %j as %j", (typed, kept) => {
    expect(studyHoursTyped(typed)).toBe(kept);
  });

  it.each([
    ["1", 60],
    ["1.", 60],
    ["1.5", 90],
    ["1.25", 75],
    [".5", 30],
    ["500", 30_000],
    // Not an amount to owe.
    ["501", null],
    ["500.01", null],
    ["0", null],
    ["0.", null],
    [".", null],
    ["", null],
  ])("reads %j as %j minutes", (hours, minutes) => {
    expect(studyDraftMinutes({ hours })).toBe(minutes);
  });

  it("opens Change hours on any amount owed without changing it", () => {
    for (const minutes of [1, 7, 20, 52, 75, 100, 179, 29_999]) {
      const draft = studyDraftFor("u1", weekly(minutes, 0));
      expect(studyDraftBody(draft)).toEqual({
        user_ids: ["u1"],
        minutes,
        kind: "weekly",
      });
    }
  });
});

describe("who owes hours, the form", () => {
  // A due day that has passed doesn't count.
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"], now: NOW });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const draft = (over: Partial<StudyHoursDraft> = {}): StudyHoursDraft => ({
    ...EMPTY_STUDY_DRAFT,
    ...over,
  });

  it("asks for people, then hours, then the day", () => {
    const nothing = draft({ hours: "", kind: "once" });
    expect(studyDraftUnmet(nothing)).toBe(WORDS.unmetPeople);
    const people = { ...nothing, userIds: new Set(["u1"]) };
    expect(studyDraftUnmet(people)).toBe(WORDS.unmetHours);
    const hours = { ...people, hours: "2" };
    expect(studyDraftUnmet(hours)).toBe(WORDS.unmetDay);
    expect(studyDraftUnmet({ ...hours, dueOn: "2027-01-31" })).toBeNull();
    // Every week has no day.
    expect(studyDraftUnmet({ ...hours, kind: "weekly" })).toBeNull();
  });

  it("sends the day only with hours owed once", () => {
    const picked = draft({
      userIds: new Set(["u1", "u2"]),
      hours: "6",
      dueOn: "2027-01-31",
    });
    expect(studyDraftBody({ ...picked, kind: "once" })).toEqual({
      user_ids: ["u1", "u2"],
      minutes: 360,
      kind: "once",
      due_on: "2027-01-31",
    });
    // The day stays in the form while Every week is picked, and isn't sent.
    expect(studyDraftBody({ ...picked, kind: "weekly" })).toEqual({
      user_ids: ["u1", "u2"],
      minutes: 360,
      kind: "weekly",
    });
  });

  it("opens on what someone owes, or a new amount when they owe nothing", () => {
    expect(studyDraftFor("u1", once(90, 30, "2027-01-31"))).toEqual({
      userIds: new Set(["u1"]),
      hours: "1.5",
      kind: "once",
      dueOn: "2027-01-31",
    });
    expect(studyDraftFor("u1", null)).toEqual({
      userIds: new Set(["u1"]),
      hours: "2",
      kind: "weekly",
      dueOn: null,
    });
  });

  it("counts who is picked on its button", () => {
    expect([0, 1, 2].map(studyAddLabel)).toEqual([
      "Add people",
      "Add 1 person",
      "Add 2 people",
    ]);
  });
});

describe("picking people", () => {
  const person = (
    userId: string,
    name: string,
    over: Partial<StudyCandidate> = {},
  ): StudyCandidate => ({
    userId,
    name,
    avatarUrl: null,
    place: null,
    newMember: false,
    owes: null,
    ...over,
  });
  const people = [
    person("a", "Amy Long", { place: 1 }),
    person("b", "José Ruiz", { place: 12 }),
    person("c", "Joe Hart", { newMember: true }),
    person("d", "Dov Kim", { newMember: true }),
  ];
  const found = (query: string) =>
    findStudyCandidates(people, query).map((p) => p.userId);
  const groups = (...picked: string[]) =>
    studyPickGroups(people, new Set(picked)).map(({ label, count, on }) => [
      label,
      count,
      on,
    ]);

  it("finds a name with or without its accents, or a number exactly", () => {
    expect(found("")).toEqual(["a", "b", "c", "d"]);
    expect(found("  ")).toHaveLength(4);
    expect(found("jose")).toEqual(["b"]);
    expect(found("José")).toEqual(["b"]);
    expect(found("JO")).toEqual(["b", "c"]);
    expect(found("12")).toEqual(["b"]);
    expect(found("#12")).toEqual(["b"]);
    // Number 1 is one person, not everyone whose number starts with it.
    expect(found("1")).toEqual(["a"]);
    expect(found("99")).toEqual([]);
  });

  it("offers New members and Everyone, on once everyone in them is picked", () => {
    expect(groups()).toEqual([
      ["New members", 2, false],
      ["Everyone", 4, false],
    ]);
    expect(groups("c")).toEqual([
      ["New members", 2, false],
      ["Everyone", 4, false],
    ]);
    expect(groups("c", "d")).toEqual([
      ["New members", 2, true],
      ["Everyone", 4, false],
    ]);
    // A chapter with no new members has no chip for them.
    expect(
      studyPickGroups([people[0]!], new Set()).map((group) => group.key),
    ).toEqual(["everyone"]);
    expect(studyPickGroups([], new Set())).toEqual([]);
  });

  it("picks a whole group, then lets it go and leaves the rest", () => {
    const some = new Set(["a", "c"]);
    const all = toggleStudyGroup(people, some, "new");
    expect([...all].sort()).toEqual(["a", "c", "d"]);
    expect([...toggleStudyGroup(people, all, "new")]).toEqual(["a"]);
    const everyone = toggleStudyGroup(people, all, "everyone");
    expect(everyone.size).toBe(4);
    expect(toggleStudyGroup(people, everyone, "everyone").size).toBe(0);
    // The set it was given is left as it was.
    expect([...some]).toEqual(["a", "c"]);
  });
});

describe("the solo timer", () => {
  const started = at(20, 19, 15);
  const start = Date.parse(started);
  const cap = STUDY_TIMER_MAX_MINUTES * 60;

  it("counts from the server's start, and shows hours from the first second", () => {
    expect(studyClock(studyTimerSeconds(started, start))).toBe("0:00:00");
    expect(studyClock(studyTimerSeconds(started, start + 2_530_999))).toBe(
      "0:42:10",
    );
    expect(studyClock(3_725)).toBe("1:02:05");
  });

  it("never runs backwards, or past where the server stops it", () => {
    // A device whose clock is behind the server's.
    expect(studyTimerSeconds(started, start - 5_000)).toBe(0);
    expect(studyTimerFull(started, start + cap * 1000 - 1)).toBe(false);
    expect(studyTimerFull(started, start + cap * 1000)).toBe(true);
    expect(studyClock(studyTimerSeconds(started, start + 86_400_000))).toBe(
      "3:00:00",
    );
  });

  it("reads a start it can't parse as not begun, never NaN", () => {
    expect(studyClock(studyTimerSeconds("soon", start))).toBe("0:00:00");
    expect(studyTimerFull("soon", start)).toBe(false);
    expect(studySince("soon", NOW)).toBe("");
  });

  it("says since when, with the day once it isn't today", () => {
    expect(studySince(started, new Date(2027, 0, 20, 20))).toMatch(
      /^Since 7:15\sPM$/,
    );
    expect(studySince(started, new Date(2027, 0, 21, 0, 30))).toMatch(
      /^Since January 20 at 7:15\sPM$/,
    );
  });
});

describe("who manages study hours", () => {
  it("is whoever holds its key, the President's included, and nobody unknown", () => {
    expect(canManageStudyHours(["geofences:manage"])).toBe(true);
    expect(canManageStudyHours(["*"])).toBe(true);
    expect(canManageStudyHours(["events:update"])).toBe(false);
    expect(canManageStudyHours(undefined)).toBe(false);
  });
});
