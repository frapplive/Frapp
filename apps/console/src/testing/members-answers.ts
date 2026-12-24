import type { ChapterRow, Lake, WeekRow } from "../lake.js";

/** Made-up answers of the lake, one set for each situation Members can be in. Every chapter and number is invented. */

const DAY = 86_400_000;

/** A chapter as a night left it: nine members, none of its first steps missing but the tenth. */
export const chapterRow = (code: string, night: string, over: Partial<ChapterRow> = {}): ChapterRow => ({
  chapter: code,
  free_place: true,
  started_on: "2026-11-24",
  recorded_since: over.started_on ?? "2026-11-24",
  kind: "chapter",
  card_on_file: false,
  recording_off: false,
  members: 9,
  never_returned: 0,
  can_notify: 6,
  invites_unused: 0,
  oldest_invite_days: null,
  last_joined_on: over.started_on ?? "2026-11-24",
  first_invite_on: over.started_on ?? "2026-11-24",
  five_writing_on: over.started_on ?? "2026-11-24",
  first_event_on: over.started_on ?? "2026-11-24",
  team_left_out: true,
  night,
  ...over,
});

/** A chapter that turned recording off: its code and its place, and nothing else. */
const offRow = (code: string, night: string): ChapterRow => ({
  ...(Object.fromEntries(Object.keys(chapterRow(code, night)).map((key) => [key, null])) as unknown as ChapterRow),
  chapter: code,
  free_place: true,
  recording_off: true,
  team_left_out: true,
  night,
});

/** A chapter's weeks from the Monday `from`, as `answers.chapter_weeks` has them: how many people did something in each, and what they did in the last. */
export function weekRows(code: string, from: string, people: readonly number[], last: Readonly<Record<string, readonly [times: number, people: number, most: number]>> = {}): WeekRow[] {
  const monday = (index: number) => new Date(Date.parse(`${from}T00:00:00Z`) + index * 7 * DAY).toISOString().slice(0, 10);
  return [
    ...people.map((count, index) => ({ chapter: code, week: monday(index), kind: "any", times: count * 4, people: count, still_in: count, most_by_one: count < 5 ? null : 4 })),
    ...Object.entries(last).map(([kind, [times, count, most]]) => ({ chapter: code, week: monday(people.length - 1), kind, times, people: count, still_in: count, most_by_one: count < 5 ? null : most })),
  ];
}

const named = (chapters: readonly ChapterRow[]) => chapters.filter((one) => !one.recording_off).map((one) => ({ chapter: one.chapter, name: `Chapter ${one.chapter.toUpperCase()}` }));
/** The lake's own row at noon in New York: made then, its newest record a minute old. */
const noon = (day: string, over: Partial<Lake["pulse"][number]> = {}) => [{ updated_at: `${day}T17:00:00Z`, newest_row_at: `${day}T16:59:10Z`, ...over }];
const situation = (day: string, chapters: ChapterRow[], weeks: WeekRow[] = [], pulse = noon(day)) => ({ now: new Date(`${day}T17:20:00Z`), answers: { pulse, chapters, chapter_names: named(chapters), chapter_weeks: weeks } satisfies Lake });

/** What is not known of a chapter that turned recording back on: nothing from before is dated or counted. */
const UNKNOWN = { never_returned: 0, last_joined_on: null, first_invite_on: null, five_writing_on: null, first_event_on: null } as const;

const JAN = "2027-01-23";
const A = chapterRow("a", JAN, { members: 24, can_notify: 15, never_returned: 4, last_joined_on: "2027-01-12" });
const A_WEEKS = weekRows("a", "2026-11-23", [8, 17, 18, 16, 3, 2, 3, 16, 17], { message: [96, 14, 41], check_in: [9, 9, 1], task: [7, 5, 2] });
const B = chapterRow("b", JAN, { started_on: "2026-12-03", last_joined_on: "2027-01-19", first_event_on: "2027-01-21" });
const B_WEEKS = weekRows("b", "2026-11-30", [3, 5, 6, 0, 0, 1, 7, 8], { message: [40, 6, 12], check_in: [7, 7, 1] });
const C = chapterRow("c", JAN, { started_on: "2027-01-14", members: 3, invites_unused: 2, oldest_invite_days: 8, five_writing_on: null, first_event_on: null });
const C_WEEKS = weekRows("c", "2027-01-11", [3, 2], { message: [5, 2, 4] });

const DEC = "2026-12-24";
const FEB = "2027-02-19";
/** Ten chapters in, the newest first: code, start, members, people this week. */
const TEN: [string, string, number, number][] = [
  ["j", "2027-02-10", 3, 2],
  ["i", "2027-02-15", 11, 5],
  ["h", "2027-02-09", 22, 12],
  ["g", "2027-02-02", 27, 14],
  ["f", "2027-01-28", 33, 19],
  ["e", "2027-01-25", 38, 22],
  ["d", "2027-01-20", 16, 11],
  ["c", "2027-01-14", 14, 12],
  ["b", "2026-12-03", 18, 16],
  ["a", "2026-11-24", 26, 23],
];

export const SITUATIONS = {
  "school-week": situation(JAN, [A, B, C], [...A_WEEKS, ...B_WEEKS, ...C_WEEKS]),
  "winter-break": situation(
    DEC,
    [
      { ...A, night: DEC, last_joined_on: "2026-12-10" },
      { ...B, night: DEC, last_joined_on: "2026-12-14", first_event_on: null, invites_unused: 5, oldest_invite_days: 16 },
    ],
    [...weekRows("a", "2026-11-23", [8, 17, 18, 16, 3], { message: [6, 3, 3] }), ...weekRows("b", "2026-11-30", [3, 5, 6, 0])],
  ),
  "ten-chapters": situation(
    FEB,
    TEN.map(([code, started_on, members], index) => chapterRow(code, FEB, { started_on, members, can_notify: Math.round(members * 0.6), never_returned: 2, card_on_file: index > 5, first_event_on: code === "j" ? null : started_on, five_writing_on: code === "j" ? null : started_on })).reverse(),
    TEN.flatMap(([code, , , people]) => weekRows(code, code === "a" ? "2027-01-11" : "2027-02-15", code === "a" ? [20, 21, 19, 22, 21, people] : [people], { message: [people * 5, people, 9], task: [3, 2, 2] })),
  ),
  "recording-off": situation(JAN, [A, offRow("b", JAN)], A_WEEKS),
  // Both turned recording off for a while: one has it on again since Wednesday, the other since the week before the term.
  "recording-back": situation(
    JAN,
    [
      { ...A, recorded_since: "2027-01-20", ...UNKNOWN, first_event_on: "2027-01-21" },
      { ...B, recorded_since: "2027-01-05", ...UNKNOWN },
    ],
    [...weekRows("a", "2026-11-23", [8, 17, 18, 16]), ...weekRows("a", "2027-01-18", [5], { message: [21, 4, 9] }), ...weekRows("b", "2026-11-30", [3, 5, 6]), ...weekRows("b", "2027-01-04", [1, 7, 8])],
  ),
  // More stuck than a section lists at once.
  "many-stuck": situation(
    JAN,
    [..."abcdefg"].map((code) => chapterRow(code, JAN, { started_on: "2027-01-14", members: 3, first_event_on: null })),
    [..."abcdefg"].flatMap((code) => weekRows(code, "2027-01-11", [3, 2])),
  ),
  // Three digits over each of twelve weeks.
  large: situation(JAN, [chapterRow("a", JAN, { members: 260, can_notify: 200, started_on: "2026-11-01" })], weekRows("a", "2026-11-02", [180, 204, 211, 208, 222, 218, 240, 41, 12, 30, 236, 248], { message: [2100, 190, 120] })),
  // Two of the fourteen who did something have left the chapter since.
  left: situation(
    JAN,
    [chapterRow("a", JAN, { members: 12 })],
    weekRows("a", "2026-12-14", [10, 0, 0, 0, 13, 14], { message: [30, 13, 9], check_in: [13, 13, 1] }).map((row) => (row.week === "2027-01-18" ? { ...row, still_in: row.people - 2 } : row)),
  ),
  "records-stopped": situation(JAN, [A], A_WEEKS, noon(JAN, { newest_row_at: `${JAN}T14:14:00Z` })),
  "new-chapter": situation(JAN, [A, B, C, chapterRow("d", JAN, { started_on: "2027-01-20", members: 1, first_invite_on: null, five_writing_on: null, first_event_on: null })], [...A_WEEKS, ...B_WEEKS, ...C_WEEKS]),
  // The hourly count stopped at 7 in the morning.
  "count-stopped": situation(JAN, [A], A_WEEKS, [{ updated_at: `${JAN}T12:00:00Z`, newest_row_at: `${JAN}T11:59:10Z` }]),
  // The nightly count stopped three nights ago, while records still arrive.
  "nights-missed": situation(JAN, [{ ...A, night: "2027-01-20" }], A_WEEKS),
  "team-counted": situation(JAN, [{ ...A, team_left_out: false }], A_WEEKS),
  "nothing-yet": situation(DEC, []),
  // Nobody that can be counted: recording off everywhere, two people in the only chapter, no chapter but a council.
  "only-off": situation(JAN, ["a", "b", "c"].map((code) => offRow(code, JAN))),
  "only-small": situation(JAN, [chapterRow("a", JAN, { started_on: "2027-01-19", members: 2, five_writing_on: null, first_event_on: null })]),
  "only-council": situation(JAN, [chapterRow("k", JAN, { kind: "council", free_place: false, members: 5 })], weekRows("k", "2026-12-21", [2, 0, 0, 3, 5])),
  // The night brought the chapters and not their weeks, whose newest is the week before.
  "half-night": situation("2027-01-26", [{ ...A, night: "2027-01-26" }], A_WEEKS),
  // One day of the week is counted.
  tuesday: situation("2027-01-26", [{ ...A, night: "2027-01-26" }], [...weekRows("a", "2026-11-23", [8, 17, 18, 16, 3, 2, 3, 16, 17, 6], { message: [9, 6, 5] })]),
  // School is back today, and the last whole week was the break's.
  "first-monday-back": situation("2027-01-11", [{ ...A, night: "2027-01-11", last_joined_on: "2026-12-10" }, { ...B, night: "2027-01-11", last_joined_on: "2026-12-14", first_event_on: null }], [
    ...weekRows("a", "2026-11-23", [8, 17, 18, 16, 3, 2, 3], { message: [4, 2, 3] }),
    ...weekRows("b", "2026-11-30", [3, 5, 6, 0, 0, 1]),
  ]),
  // A Monday: the week that ended yesterday, whole.
  monday: situation(
    "2027-01-25",
    [
      { ...A, night: "2027-01-25" },
      chapterRow("k", "2027-01-25", { kind: "council", free_place: false, members: 5, started_on: "2027-01-04" }),
    ],
    [...A_WEEKS, ...weekRows("a", "2027-01-25", [0]), ...weekRows("k", "2027-01-04", [2, 3, 4, 0])],
  ),
} as const;
