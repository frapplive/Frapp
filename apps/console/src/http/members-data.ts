/**
 * What Members › Chapters shows (GET /members.json), from the lake's answers (lake.ts) alone. Every word is made here.
 *
 * Counts, never a percentage, and nobody by name. The chapter that needs a person comes first, and only while school is
 * in: over a break nothing is called stuck. A page that can't be trusted says so before any number, and what wasn't
 * counted is said to be, never shown as nobody.
 */

import type { MembersChapter, MembersData } from "../../web/routes.js";
import { dayIn, ZONE } from "../day.js";
import { LakeNotReady, type ChapterRow, type Lake, type WeekRow } from "../lake.js";
import { dayLabel } from "../metrics.js";
import { schoolBack, termOf } from "../terms.js";
import { count, plural } from "./text.js";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/** A scheduled job leaves a record every minute, so a gap this long is a feed that stopped. */
const RECORDS_STOPPED_MS = HOUR / 2;
/** The answers are made every hour and kept here for one more, so older than this means they stopped being made. */
const ANSWERS_STOPPED_MS = 2.5 * HOUR;
/** A chapter's first goal, and how many days of a term without anybody joining make it stuck on the way there. */
const FIRST_GOAL = 10;
const STUCK_DAYS = 7;
/** Fewer people than this are not a group, so what they did isn't counted: lake/answers/chapter_weeks.sql leaves out their weeks. */
const GROUP = 3;
/** How many days of a school week must be counted before it is held against whole ones: most of the five. */
const WEEK_KNOWN_DAYS = 3;
/** A chapter's chat has begun once this many have written (`five_writing_on`). */
const WRITERS_FEW = 5;
/** Fewer weeks than this are no shape, so no bars are drawn; and no more than the newest twelve. */
const WEEKS_FEW = 5;
const WEEKS_MOST = 12;
/** The founding chapters' free places (@repo/validation `FOUNDING_CHAPTER_COUNT`; this workspace takes no app package). */
const FREE_PLACES = 25;

const startOf = (day: string) => Date.parse(`${day}T00:00:00Z`);
const dayAfter = (day: string, days: number) => new Date(startOf(day) + days * DAY).toISOString().slice(0, 10);
const daysFrom = (from: string, to: string) => (startOf(to) - startOf(from)) / DAY;
const mondayOf = (day: string) => dayAfter(day, -((new Date(startOf(day)).getUTCDay() + 6) % 7));
/** "November 24", with its year once that could be taken for the last one. */
const longDate = (day: string, today: string) => `${dayLabel(day)}${daysFrom(day, today) < 330 ? "" : `, ${day.slice(0, 4)}`}`;
const shortDate = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const weekday = new Intl.DateTimeFormat("en-US", { weekday: "long", timeZone: "UTC" });
const clock = new Intl.DateTimeFormat("en-US", { timeZone: ZONE, hour: "numeric", minute: "2-digit" });
const lengthOf = (ms: number) => (ms < HOUR ? plural(Math.round(ms / 60_000), "minute") : ms < 2 * DAY ? plural(Math.round(ms / HOUR), "hour") : plural(Math.round(ms / DAY), "day"));
/** The parts that hold, as one line in sentence case. */
const joined = (parts: readonly (string | false | null | undefined)[]) => {
  const line = parts.filter(Boolean).join(" · ");
  return line.charAt(0).toUpperCase() + line.slice(1);
};
const middle = (sorted: readonly number[]) => sorted[Math.floor(sorted.length / 2)] as number;

/** The page with its first line alone: nothing under it can be shown. */
const only = (symbol: MembersData["line"]["symbol"], word: string, title: string, detail: string): MembersData => ({ line: { symbol, word, title, detail }, sections: [], places: null });

/** What the page says when the answers could not be read. */
export const membersUnread = (error: unknown): MembersData =>
  error instanceof LakeNotReady
    ? only("idle", "Not set up", "Member records aren't set up yet", "The tables this page reads don't exist, or the console can't open them")
    : only("bad", "Not read", "The numbers couldn't be read", "BigQuery gave no answer the console could use");

/** Why the numbers can't be trusted, when they can't: how long nothing has come, and when the last did. `uncounted` is how many chapters lack the week the page is about. */
function stopped(pulse: Lake["pulse"][number], night: string, uncounted: number, now: Date): { title: string; detail: string } | null {
  const today = dayIn(now);
  const at = (moment: Date) => `${dayIn(moment) === today ? "" : `on ${longDate(dayIn(moment), today)} `}at ${clock.format(moment)}`;
  const made = new Date(pulse.updated_at);
  const age = now.getTime() - made.getTime();
  if (age > ANSWERS_STOPPED_MS) return { title: `Not counted for ${lengthOf(age)}`, detail: `The last count was made ${at(made)}` };
  if (!pulse.newest_row_at) return { title: "No records for two weeks", detail: `Updated at ${clock.format(made)}` };
  const newest = new Date(pulse.newest_row_at);
  const gap = made.getTime() - newest.getTime();
  if (gap > RECORDS_STOPPED_MS) return { title: `No records for ${lengthOf(gap)}`, detail: `The last one came ${at(newest)}` };
  // The chapters are counted once a night, on their own. From before two weeks ago the lake reads only Sundays, so the night
  // it still has may not be the last there was.
  if (daysFrom(night, today) > 14) return { title: "Chapters not counted for over two weeks", detail: "They are counted every night" };
  if (daysFrom(night, today) > 1) return { title: `Chapters not counted since ${longDate(night, today)}`, detail: "They are counted every night" };
  if (uncounted) return { title: "Only part of the last count arrived", detail: `The week is missing for ${plural(uncounted, "chapter")}` };
  return null;
}

export function membersData({ pulse: [pulse], chapters, chapter_names, chapter_weeks }: Lake, now: Date): MembersData {
  const today = dayIn(now);
  const monday = mondayOf(today);
  // One chapter left at an older night dates the whole page.
  const night = chapters.map((one) => one.night).sort()[0];
  if (!pulse || !night) {
    // Before the first night, or when nights stopped in the lake's first week: after that it still has a Sunday's (lake/nights.sql).
    return only("idle", "Not counted", "No chapter has been counted in the last two weeks", joined(["Chapters are counted every night", pulse?.newest_row_at && `newest record ${clock.format(new Date(pulse.newest_row_at))}`]));
  }

  // The chapters' numbers are the nightly count's, whatever the time of the newest record.
  const asOf = `as of ${night === today ? "last night" : longDate(night, today)}`;

  // The week the count last reached. On a Monday that is the week before, whole, and not a week of a few hours.
  const week = mondayOf(dayAfter(night, -1));
  const when = week === monday ? "this week" : week === dayAfter(monday, -7) ? "last week" : `in the week of ${longDate(week, today)}`;
  // The page's week is judged by its own term, so the last week of a break isn't on the Monday school is back. Who is stuck is about today.
  const school = termOf(week);
  const term = termOf(monday);
  // A day or two of a school week is no match for whole ones. Over a break, a usual week is said on any day: it shows what the break is from.
  const comparable = !school || daysFrom(week, night) >= WEEK_KNOWN_DAYS;
  const soFar = comparable ? when : `so far ${when}`;

  const nameOf = new Map(chapter_names.map((one) => [one.chapter, one.name]));
  const known = chapters.filter((one) => !one.recording_off);
  const council = (one: ChapterRow) => one.kind === "council";
  const members = (one: ChapterRow) => one.members ?? 0;
  /**
   * Each chapter's weeks, from the one its record begins in up to the page's. A night can hold rows of two runs, with
   * somebody new in the second, so `still_in` is held to the members the page gives beside it.
   */
  const weeksOf = new Map(
    known.map((one) => {
      const first = mondayOf(one.recorded_since ?? week);
      const rows = chapter_weeks.filter((row) => row.chapter === one.chapter && row.week >= first && row.week <= week);
      return [one.chapter, rows.map((row) => ({ ...row, still_in: Math.min(row.still_in, members(one)) }))];
    }),
  );
  /** What a chapter's people did in the page's week. `people` holds who has left since too, so the page says `still_in` of it: never more than are members. */
  const did = (one: ChapterRow, kind: string) => weeksOf.get(one.chapter)?.find((row) => row.week === week && row.kind === kind);
  /** How many members did something at all; null where that isn't known. A council's own events aren't counted yet, so whatever is counted of one is too few. */
  const active = (one: ChapterRow) => (council(one) ? null : (did(one, "any")?.still_in ?? null));

  // One or two people have no weeks, and a chapter whose record began after the page's has no count of it to miss.
  const uncounted = known.filter((one) => members(one) >= GROUP && !did(one, "any") && (one.recorded_since ?? week) < dayAfter(week, 7)).length;
  const old = stopped(pulse, night, uncounted, now);

  /** Days since the last person joined, or since the record begins when nobody has since, counted from the term's start when that was before it. */
  const waited = (one: ChapterRow) => {
    const last = one.last_joined_on ?? one.recorded_since ?? today;
    return { days: daysFrom(last, today), school: term ? daysFrom(last > term.from ? last : term.from, today) : 0 };
  };
  const isStuck = (one: ChapterRow) => !council(one) && members(one) < FIRST_GOAL && waited(one).school >= STUCK_DAYS;
  const startedNow = (one: ChapterRow) => one.started_on !== null && one.started_on >= week && one.started_on < dayAfter(week, 7);
  /** "Thursday" in the week that is running, else the date. */
  const dayOf = (day: string) => (day >= monday ? weekday.format(startOf(day)) : longDate(day, today));

  function chapterOf(one: ChapterRow): MembersChapter {
    const size = members(one);
    const people = active(one);
    // It turned recording off and on again since it started, and nothing is known from before that.
    const since = one.recorded_since !== one.started_on && one.recorded_since;
    const span = since && since > week ? `since ${dayOf(since)}` : soFar;
    const some = size < GROUP ? null : people === null ? `Not counted ${when}` : did(one, "any")?.people ? `${people} of ${size} did something ${span}` : `Nobody ${span}`;
    const bars = (weeksOf.get(one.chapter) ?? [])
      .filter((row) => row.kind === "any")
      .map((row) => (row.week === week ? { ...row, people: row.still_in } : row))
      .sort((a, b) => a.week.localeCompare(b.week));
    const base = {
      key: one.chapter,
      name: nameOf.get(one.chapter) ?? "A chapter",
      chip: council(one) ? "Council" : null,
      // A small one that started this week is listed under those words, so it says the date.
      sub: joined([plural(size, "member"), one.started_on && `started ${size < FIRST_GOAL ? longDate(one.started_on, today) : dayOf(one.started_on)}`, since && `recorded since ${dayOf(since)}`]),
      end: people === null ? null : `${people} of ${size}`,
      weeks: people === null || bars.length < WEEKS_FEW ? null : barsOf(bars.slice(-WEEKS_MOST), comparable),
    };
    if (council(one)) return { ...base, big: "Council events aren't counted yet", lines: [] };

    const reached = `${one.can_notify ?? 0} can get notifications${one.never_returned ? `. ${one.never_returned} ${one.never_returned === 1 ? "hasn't" : "haven't"} opened Frapp since the day they joined` : ""}`;
    // Numbers that can't be trusted judge nobody.
    if (old) return { ...base, big: some, lines: [reached] };

    const firstEvent = !since && one.first_event_on && one.first_event_on >= week && `First event was ${dayOf(one.first_event_on)}`;
    if (size < FIRST_GOAL) {
      const steps = joined([
        `${FIRST_GOAL - size} short of ${FIRST_GOAL} members`,
        // Nobody holds an event over a break.
        school && !since && !one.first_event_on && "no event yet",
        school && !since && size >= WRITERS_FEW && !one.five_writing_on && `fewer than ${WRITERS_FEW} have written`,
      ]);
      const unused = one.invites_unused ?? 0;
      const age = one.oldest_invite_days ?? 0;
      const invites = unused && age >= STUCK_DAYS ? `${plural(unused, "invite")} unused, ${unused === 1 ? "" : unused === 2 ? "the older one " : "the oldest "}${plural(age, "day")} old` : null;
      // Somebody alone who has invited nobody has one thing to do.
      if (size < 2 && !since && !one.first_invite_on) return { ...base, big: "No invite sent yet", lines: [] };
      const big = isStuck(one) ? `Nobody has joined in ${plural(waited(one).days, "day")}` : (some ?? steps);
      const came = did(one, "check_in")?.still_in;
      const event = firstEvent && joined([firstEvent, !!came && `${plural(came, "person", "people")} checked themselves in ${span}`]);
      return { ...base, big, lines: [some, steps, event, invites].filter((line): line is string => !!line && line !== big) };
    }

    const past = bars.filter((row) => row.week < week && row.week > (one.recorded_since ?? "") && termOf(row.week)).map((row) => row.people);
    const usual = past.length < 3 ? 0 : middle(past.sort((a, b) => a - b));
    const [messages, came, tasks, minutes] = ["message", "check_in", "task", "minutes"].map((kind) => did(one, kind));
    const lines = [
      comparable && (people ?? 0) * 2 < usual && `A usual school week: ${usual}`,
      school &&
        people &&
        joined([
          // Each is how many people. A check-in an officer made for them isn't counted (`chapter_weeks`), so this says it was their own.
          messages ? `${messages.still_in} wrote in chat` : "nobody wrote in chat",
          came ? `${came.still_in} checked themselves in` : "no self check-ins",
          tasks ? `${tasks.still_in} finished a task` : "no tasks finished",
          minutes ? `${minutes.still_in} posted minutes` : "no minutes posted",
        ]),
      school && messages?.most_by_one && messages.most_by_one * 3 >= messages.times && `One person wrote ${count(messages.most_by_one)} of ${count(messages.times)} messages`,
      reached,
      firstEvent,
    ];
    return { ...base, big: some, lines: lines.filter((line): line is string => !!line) };
  }

  /** The smallest share first in a school week, else as they started; councils after the chapters. */
  const inOrder = (list: readonly ChapterRow[]) => {
    const share = (one: ChapterRow) => (school ? (active(one) ?? 0) / Math.max(1, members(one)) : 0);
    return [...list].sort((a, b) => Number(council(a)) - Number(council(b)) || share(a) - share(b)).map(chapterOf);
  };
  // Nothing tells one chapter with recording off from another, so they are one row.
  const offNow = chapters.length - known.length;
  const off = {
    key: "off",
    title: "Recording off",
    chapters: offNow
      ? [{ key: "off", name: offNow === 1 ? "A chapter" : plural(offNow, "chapter"), chip: null, sub: `Nothing is recorded about how ${offNow === 1 ? "it uses" : "they use"} Frapp`, big: null, lines: [], end: null, weeks: null }]
      : [],
  };

  if (old) {
    return { line: { symbol: "bad", word: "Stopped", title: old.title, detail: old.detail }, sections: [{ key: "rest", title: joined([asOf]), chapters: known.map(chapterOf) }, off].filter((section) => section.chapters.length), places: null };
  }

  const stuck = known.filter(isStuck);
  const started = known.filter((one) => !council(one) && startedNow(one));
  const fresh = started.filter((one) => members(one) < FIRST_GOAL && !stuck.includes(one));
  const rest = known.filter((one) => !stuck.includes(one) && !fresh.includes(one));
  const judged = known.filter((one) => active(one) !== null);
  const counted = judged.filter(active);
  // Of members, not people: somebody in two chapters is a member of each, and counts in each.
  const people = counted.reduce((sum, one) => sum + (active(one) ?? 0), 0);
  const small = known.filter((one) => !council(one) && members(one) < GROUP).length;
  const nobody = !judged.length ? "No chapter can be counted" : `No member did anything ${soFar}${judged.length < chapters.length ? ` in the ${plural(judged.length, "chapter")} counted` : ""}`;
  const back = schoolBack(monday);
  const taken = chapters.filter((one) => one.free_place);
  const cards = taken.filter((one) => one.card_on_file).length;

  return {
    line: {
      symbol: "ok",
      word: "Working",
      title: people ? `${plural(people, "member")} did something ${soFar}, in ${plural(counted.length, "chapter")}` : nobody,
      detail: joined([
        `Updated at ${clock.format(new Date(pulse.updated_at))}`,
        `newest record ${clock.format(new Date(pulse.newest_row_at as string))}`,
        `chapters ${asOf}`,
        !term ? `school is out${back ? ` until ${dayLabel(back)}` : ""}` : !school && `school was out ${when}`,
        !people && small > 0 && `${plural(small, "chapter")} ${small === 1 ? "is" : "are"} too small to count`,
        offNow > 0 && `${plural(offNow, "chapter")} ${offNow === 1 ? "has" : "have"} recording turned off`,
        known.some((one) => !one.team_left_out) && "the team is counted, because the team list matches no account",
      ]),
    },
    sections: [
      { key: "stuck", title: "Stuck", whole: true, chapters: inOrder(stuck) },
      { key: "new", title: `Started ${when}`, chapters: inOrder(fresh) },
      { key: "rest", title: stuck.length || fresh.length ? "Other chapters" : "Chapters", chapters: inOrder(rest) },
      off,
    ].filter((section) => section.chapters.length),
    places: {
      title: `${taken.length} of ${FREE_PLACES} free places taken`,
      detail: joined([
        // Whether a chapter with recording off has a card isn't known.
        cards ? `${taken.some((one) => one.recording_off) ? "at least " : ""}${cards} with a card on file` : !taken.some((one) => one.recording_off) && "no card on file yet",
        started.length > 0 && `${plural(started.length, "chapter")} started ${when}`,
      ]),
    },
  };
}

/** A chapter's weeks as bars, with what a screen reader says of them. `whole` is false while the last holds too few days to stand beside the others. */
function barsOf(rows: readonly WeekRow[], whole: boolean): NonNullable<MembersChapter["weeks"]> {
  const bars = rows.map((one, index) => ({ week: one.week, people: one.people, off: !termOf(one.week), partial: !whole && index === rows.length - 1 }));
  const [first, last] = [rows[0] as WeekRow, rows.at(-1) as WeekRow];
  return {
    bars,
    from: shortDate.format(startOf(first.week)),
    to: `${shortDate.format(startOf(last.week))}${whole ? "" : ", so far"}`,
    said: `People who did something each week from ${dayLabel(first.week)}: ${bars.map((one) => `${one.people}${one.off ? " on a school break" : ""}${one.partial ? " so far" : ""}`).join(", ")}`,
  };
}
