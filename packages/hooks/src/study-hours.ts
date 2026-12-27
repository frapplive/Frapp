/**
 * Study hours (#8758; `spec/behavior/study-hours.md`): the words both apps
 * show and the lines they draw, for the member's Hours page (`frapp/profile`)
 * and the page whoever manages study hours works from (`frapp/settings`).
 *
 * Pure: the reads are `use-study-hours.ts`, and everything here turns their
 * bodies into what a row says.
 */
import type { components } from "@repo/api-sdk";
import {
  addIsoDays,
  formatDaySpan,
  formatDayStub,
  formatDayWords,
  formatStubYear,
  formatTimeOfDay,
  formatTimeRange,
  formatWeekdayDay,
  localIsoDate,
  parseBareDateLocalNoon,
} from "@repo/formatting";
import {
  can,
  isStudyRequirementMinutes,
  localWeekStart,
  STUDY_TIMER_MAX_MINUTES,
  type StudyRequirementKind,
} from "@repo/validation";
import { foldForSearch } from "./channel-members";
import {
  durationWords,
  studyDoneFigure,
  studyDueDay,
  studyFigure,
  studyOwedFigure,
} from "./profile-records";

export type MyStudyHours = components["schemas"]["MyStudyHoursDto"];
export type StudyOwed = components["schemas"]["StudyOwedDto"];
export type StudySessionEntry = components["schemas"]["StudySessionLineDto"];
export type StudyWeekRead = components["schemas"]["StudyWeekDto"];
export type StudySemesterRead = components["schemas"]["StudySemesterDto"];
export type StudyPersonRead = components["schemas"]["StudyPersonDto"];
export type StudyRequirementsBody =
  components["schemas"]["SetStudyRequirementsDto"];

/** "these 52 minutes", and "this hour" for one. */
const these = (length: string) =>
  length.startsWith("1 ") && !length.includes(" ", 2)
    ? `this ${length.slice(2)}`
    : `these ${length}`;

export const STUDY_HOURS_WORDS = {
  title: "Study hours",
  // The member's own (Profile, Hours, Study).
  alone: "Study on your own",
  start: "Start",
  stop: "Stop",
  since: (clock: string) => `Since ${clock}`,
  startFailed: "The timer didn't start.",
  stopFailed: "The timer didn't stop.",
  /** After Stop: what it came to. */
  stopped: (length: string) => `${length} added`,
  tooShort: "Under a minute, so nothing was added",
  next: "Next sessions",
  semester: "This semester",
  ownTime: "Your own time",
  loading: "Loading study hours",
  failed: "Study hours didn't load",
  takeOff: "Take off",
  /** On a row's menu, naming how much goes. */
  takeOffThese: (length: string) => `Take off ${these(length)}`,
  takeOffTitle: (length: string) => `Take off ${these(length)}?`,
  takeOffLine: "They stop counting. This can't be undone.",
  takeOffFailed: "Those hours weren't taken off.",
  takenOff: "Hours taken off",
  cancel: "Cancel",
  more: (name: string) => `More for ${name}`,
  // Whoever manages study hours.
  add: "Add people",
  views: "Who to show",
  owe: "Assigned",
  everyone: "Everyone",
  short: "Short",
  done: "Done",
  nothingYet: "Nothing yet",
  nobodyOwed: "Nobody owed hours that week.",
  weeks: { previous: "Previous week", next: "Next week" },
  semesters: { previous: "Previous semester", next: "Next semester" },
  thisWeek: "This week",
  message: "Message",
  change: "Change hours",
  changeShort: "Change",
  offList: "Take off the list",
  offListTitle: (name: string) => `Take ${name} off the list?`,
  offListLine: "They owe no hours from this week on.",
  offListFailed: (name: string) => `${name} is still on the list.`,
  offListDone: (name: string) => `${name} owes no hours`,
  onTheirOwn: "On their own",
  markedBy: (name: string) => `Marked by ${name}`,
  by: (name: string) => `By ${name}`,
  openSession: "Open the event",
  owesNothing: "Owes no hours",
  nothingThisSemester: "No study hours this semester.",
  nothingThatSemester: "No study hours that semester.",
  columns: { name: "Name", sessions: "Sessions", hours: "Hours" },
  // Who owes hours, the form.
  formTitle: "Who owes hours",
  private: "Private",
  find: "Find a name or number",
  peopleFailed: "Couldn't load your chapter's members.",
  nobodyFound: "No one by that name or number.",
  newMembers: "New members",
  hours: "hours",
  hour: "hour",
  howMany: "How many",
  howOften: "How often",
  weekly: "Every week",
  once: "Once",
  due: "By",
  dueDay: "The day they're due",
  pickDay: "Pick a day",
  save: "Save",
  unmetPeople: "People needed",
  unmetHours: "Hours needed",
  unmetDay: "Day needed",
  saveFailed: "Those hours weren't saved.",
  saved: (count: number) =>
    count === 1 ? "Hours set for 1 person" : `Hours set for ${count} people`,
} as const;

const WORDS = STUDY_HOURS_WORDS;

/**
 * Who sets what others owe, sees everyone's hours and takes time off
 * ("Manage study hours"; its key is older than its name).
 */
export function canManageStudyHours(
  permissions: readonly string[] | null | undefined,
): boolean {
  return can("geofences:manage", permissions ?? []);
}

// ── Figures ─────────────────────────────────────────────────────────────

/** "hour" beside a figure that reads 1, else "hours". */
function hoursWord(figure: string): string {
  return figure === "1" ? WORDS.hour : WORDS.hours;
}

/** "3 hours", as they were set. */
function owedAmount(minutes: number): string {
  const figure = studyOwedFigure(minutes);
  return `${figure} ${hoursWord(figure)}`;
}

/** "1.8" and "of 3 hours", drawn in two weights, and the whole for a reader. */
export interface StudyProgress {
  figure: string;
  of: string;
  /** 0 to 1, for a bar. */
  share: number;
  met: boolean;
  spoken: string;
}

export function studyProgress(owed: StudyOwed): StudyProgress {
  const figure = studyDoneFigure(owed.done_minutes, owed.minutes);
  const of = `of ${owedAmount(owed.minutes)}`;
  return {
    figure,
    of,
    share: owed.minutes > 0 ? Math.min(1, owed.done_minutes / owed.minutes) : 1,
    met: owed.done_minutes >= owed.minutes,
    spoken: `${figure} ${of}`,
  };
}

/** "3 hours every week", "6 hours by Sunday, January 31". */
export function owedWords(owed: StudyOwed, now: Date = new Date()): string {
  const amount = owedAmount(owed.minutes);
  if (owed.kind === "weekly") return `${amount} every week`;
  const due = owed.due_on
    ? studyDueDay(owed.due_on, now, formatWeekdayDay)
    : null;
  return due ? `${amount} by ${due}` : amount;
}

// ── A stretch of study ──────────────────────────────────────────────────

/** A row for one stretch of study, a host's mark or a solo timer. */
export interface StudyRow {
  id: string;
  alone: boolean;
  /** The event it was at, for opening it; `null` for a solo timer. */
  eventId: string | null;
  title: string;
  /** "Tuesday, January 19 · 4:10 – 5:02 PM". */
  meta: string;
  /** "52 minutes". */
  length: string;
  spoken: string;
  /** Whether it can be taken off: solo time, unless it once earned points. */
  removable: boolean;
}

function studyRow(
  entry: StudySessionEntry,
  title: string,
  meta: (string | null | undefined)[],
): StudyRow {
  const length = durationWords(entry.minutes);
  const line = meta.filter(Boolean).join(" · ");
  return {
    id: entry.id,
    alone: entry.kind === "alone",
    eventId: entry.event_id,
    title,
    meta: line,
    length,
    spoken: [title, line, length].filter(Boolean).join(", "),
    removable: entry.removable,
  };
}

/** Where a hosted session was, or its name when the event has no place. */
function sessionPlace(entry: StudySessionEntry): string {
  return entry.location?.trim() || entry.name?.trim() || WORDS.title;
}

/** One of your own, beside its day: its line is "52 minutes". */
export interface MyStudyRow extends StudyRow {
  day: { month: string; date: string };
}

/** The member's own semester, newest first, as the server sends it. */
export function myStudyRows(
  mine: Pick<MyStudyHours, "sessions">,
  now: Date = new Date(),
): MyStudyRow[] {
  return mine.sessions.map((entry) => {
    const row = studyRow(
      entry,
      entry.kind === "alone" ? WORDS.ownTime : sessionPlace(entry),
      [formatWeekdayDay(entry.starts_at, now)],
    );
    return {
      ...row,
      meta: [row.length, formatStubYear(entry.starts_at, now)]
        .filter(Boolean)
        .join(" · "),
      day: formatDayStub(entry.starts_at),
    };
  });
}

/**
 * One member's sessions as whoever manages study hours reads them: when a
 * solo one ran, or who marked a hosted one. `brief` is the phone's, which
 * drops the date to the weekday under a heading that names the week.
 */
function personRow(
  entry: StudySessionEntry,
  brief: boolean,
  now: Date,
): StudyRow {
  const day = brief
    ? weekdayOf(entry.starts_at)
    : formatWeekdayDay(entry.starts_at, now);
  if (entry.kind === "alone") {
    return studyRow(entry, WORDS.onTheirOwn, [
      day,
      formatTimeRange(entry.starts_at, entry.ends_at, now),
    ]);
  }
  const by = entry.marked_by_name?.trim();
  return studyRow(entry, sessionPlace(entry), [
    day,
    by ? (brief ? WORDS.by(by) : WORDS.markedBy(by)) : null,
  ]);
}

function weekdayOf(value: string): string | null {
  const at = new Date(value);
  return Number.isNaN(at.getTime())
    ? null
    : at.toLocaleDateString(undefined, { weekday: "long" });
}

// ── Weeks ───────────────────────────────────────────────────────────────

/** The Sunday this week started on, as the API names a week. */
export function thisStudyWeek(now: Date = new Date()): string {
  return localIsoDate(localWeekStart(now));
}

/** The week `weeks` before or after, both Sundays. */
export function stepStudyWeek(week: string, weeks: number): string {
  return addIsoDays(week, weeks * 7);
}

/**
 * "This week", else its days: "January 11 to 17", "January 31 to February 6".
 * The year only when it isn't this one.
 */
export function studyWeekLabel(week: string, now: Date = new Date()): string {
  if (week === thisStudyWeek(now)) return WORDS.thisWeek;
  const from = parseBareDateLocalNoon(week);
  const to = parseBareDateLocalNoon(stepStudyWeek(week, 1));
  if (!from || !to) return week;
  to.setDate(to.getDate() - 1);
  return formatDaySpan(from, to, now) ?? week;
}

// ── Who owes hours, one week ────────────────────────────────────────────

export interface StudyOwedRow {
  userId: string;
  name: string;
  avatarUrl: string | null;
  /** "Nothing yet", "Monday, and alone", "By Sunday, January 31". */
  under: string;
  progress: StudyProgress;
  owed: StudyOwed;
}

const LISTS = (parts: readonly string[]): string =>
  parts.length < 2
    ? (parts[0] ?? "")
    : `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;

/**
 * How someone got the hours they have: the days a host marked them, then
 * whether they studied alone. "Monday", "Monday and Wednesday", "Monday, and
 * alone", "Alone, twice".
 */
export function studyWaysLine(sessions: readonly StudySessionEntry[]): string {
  if (sessions.length === 0) return WORDS.nothingYet;
  const oldestFirst = [...sessions].sort((a, b) =>
    a.starts_at.localeCompare(b.starts_at),
  );
  const days = [
    ...new Set(
      oldestFirst
        .filter((entry) => entry.kind === "hosted")
        .map((entry) => weekdayOf(entry.starts_at))
        .filter((day): day is string => day !== null),
    ),
  ];
  const alone = sessions.filter((entry) => entry.kind === "alone").length;
  if (days.length === 0) {
    if (alone === 1) return "Alone";
    return `Alone, ${alone === 2 ? "twice" : `${alone} times`}`;
  }
  return alone > 0 ? `${LISTS(days)}, and alone` : LISTS(days);
}

/**
 * Who owes hours that week, split into who is short and who is done. Short
 * is in order of how far off they are, furthest first; Done is by name, as
 * the server sends them.
 */
export function studyOwedRows(
  week: StudyWeekRead,
  now: Date = new Date(),
): { short: StudyOwedRow[]; done: StudyOwedRow[]; total: number } {
  const rows = week.members.map((member): StudyOwedRow => ({
    userId: member.user_id,
    name: member.display_name,
    avatarUrl: member.avatar_url,
    under:
      member.owed.kind === "once" && member.owed.due_on
        ? `${WORDS.due} ${studyDueDay(member.owed.due_on, now, formatWeekdayDay) ?? member.owed.due_on}`
        : studyWaysLine(member.sessions),
    progress: studyProgress(member.owed),
    owed: member.owed,
  }));
  return {
    short: rows
      .filter((row) => !row.progress.met)
      .sort((a, b) => a.progress.share - b.progress.share),
    done: rows.filter((row) => row.progress.met),
    total: rows.length,
  };
}

// ── One person ──────────────────────────────────────────────────────────

export interface StudyPersonWeek {
  week: string;
  /** "This week", "January 11 to 17". */
  label: string;
  /** What they did of what they owed that week, or `null` when they owed nothing. */
  progress: StudyProgress | null;
  /** The week's time, said when nothing was owed: "2 hours". */
  length: string;
  rows: StudyRow[];
}

/** One member's semester, week by week, newest first. */
export function studyPersonWeeks(
  person: Pick<StudyPersonRead, "weeks">,
  options: { brief?: boolean; now?: Date } = {},
): StudyPersonWeek[] {
  const now = options.now ?? new Date();
  return person.weeks.map((week) => ({
    week: week.week_start,
    label: studyWeekLabel(week.week_start, now),
    progress: week.owed ? studyProgress(week.owed) : null,
    length: durationWords(week.minutes),
    rows: week.sessions.map((entry) =>
      personRow(entry, options.brief ?? false, now),
    ),
  }));
}

// ── The semester's totals ───────────────────────────────────────────────

export interface StudyTotalRow {
  userId: string;
  name: string;
  avatarUrl: string | null;
  sessions: string;
  hours: string;
  spoken: string;
}

export interface StudyTotals {
  /** "This semester", "Fall 2026". */
  label: string;
  /** "27 sessions · 41 people · 486 hours". */
  line: string;
  rows: StudyTotalRow[];
  /** The semester to step back to (its id) and forward to (`null` id: now). */
  previous: string | undefined;
  next: string | null | undefined;
}

const count = (n: number, one: string, many: string) =>
  `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;

export function studyTotals(semester: StudySemesterRead): StudyTotals {
  // Newest first, with the one running now ahead of them all.
  const all: (string | null)[] = [null, ...semester.past.map(({ id }) => id)];
  const at = all.indexOf(semester.id);
  const total = studyFigure(semester.minutes);
  return {
    label: semester.label ?? WORDS.semester,
    line: [
      count(semester.hosted_sessions, "session", "sessions"),
      count(semester.people, "person", "people"),
      `${total} ${hoursWord(total)}`,
    ].join(" · "),
    rows: semester.members.map((member) => {
      const sessions = member.sessions.toLocaleString("en-US");
      const hours = studyFigure(member.minutes);
      return {
        userId: member.user_id,
        name: member.display_name,
        avatarUrl: member.avatar_url,
        sessions,
        hours,
        spoken: `${member.display_name}, ${count(member.sessions, "session", "sessions")}, ${hours} ${hoursWord(hours)}`,
      };
    }),
    previous: all[at + 1] ?? undefined,
    next: at > 0 ? all[at - 1] : undefined,
  };
}

// ── Who owes hours, the form ────────────────────────────────────────────

export interface StudyHoursDraft {
  userIds: ReadonlySet<string>;
  /** As typed, so "1." can become "1.5". */
  hours: string;
  kind: StudyRequirementKind;
  /** `YYYY-MM-DD`, kept while Every week is picked. */
  dueOn: string | null;
}

export const EMPTY_STUDY_DRAFT: StudyHoursDraft = {
  userIds: new Set(),
  hours: "2",
  kind: "weekly",
  dueOn: null,
};

/** Whether hours can still be due that day: today or later. */
function canBeDue(day: string | null, now: Date): day is string {
  return day !== null && day >= localIsoDate(now);
}

/**
 * Change hours, from what they owe now (or a new amount when nothing). A day
 * already past is left to pick again: the week it was in still shows it.
 */
export function studyDraftFor(
  userId: string,
  owed: StudyOwed | null,
  now: Date = new Date(),
): StudyHoursDraft {
  return {
    ...EMPTY_STUDY_DRAFT,
    userIds: new Set([userId]),
    ...(owed
      ? {
          hours: studyOwedFigure(owed.minutes),
          kind: owed.kind,
          dueOn: canBeDue(owed.due_on, now) ? owed.due_on : null,
        }
      : {}),
  };
}

/**
 * What the hours field keeps of what was typed: up to "500", or "1.25". A
 * comma is a point, as a phone's number pad has it in some regions.
 */
export function studyHoursTyped(text: string): string {
  const [whole = "", ...rest] = text
    .replaceAll(",", ".")
    .replace(/[^\d.]/g, "")
    .split(".");
  const short = whole.slice(0, 3);
  return rest.length > 0 ? `${short}.${rest.join("").slice(0, 2)}` : short;
}

/** The typed hours in minutes, or `null` when they aren't an amount to owe. */
export function studyDraftMinutes(draft: Pick<StudyHoursDraft, "hours">) {
  if (!/\d/.test(draft.hours)) return null;
  const minutes = Math.round(Number(draft.hours) * 60);
  return isStudyRequirementMinutes(minutes) ? minutes : null;
}

/** Why the form can't be saved yet, or `null`. */
export function studyDraftUnmet(
  draft: StudyHoursDraft,
  now: Date = new Date(),
): string | null {
  if (draft.userIds.size === 0) return WORDS.unmetPeople;
  if (studyDraftMinutes(draft) === null) return WORDS.unmetHours;
  if (draft.kind === "once" && !canBeDue(draft.dueOn, now)) {
    return WORDS.unmetDay;
  }
  return null;
}

/** "Add 2 people"; "Add people" with nobody picked. */
export function studyAddLabel(picked: number): string {
  if (picked === 0) return WORDS.add;
  return `Add ${picked} ${picked === 1 ? "person" : "people"}`;
}

export function studyDraftBody(draft: StudyHoursDraft): StudyRequirementsBody {
  return {
    user_ids: [...draft.userIds],
    minutes: studyDraftMinutes(draft) ?? 0,
    kind: draft.kind,
    ...(draft.kind === "once" ? { due_on: draft.dueOn } : {}),
  };
}

/** Someone who can be given hours. */
export interface StudyCandidate {
  userId: string;
  name: string;
  avatarUrl: string | null;
  /** Their number in the chapter's order, or `null`. */
  place: number | null;
  newMember: boolean;
  /** What they owe already, which saving replaces: "3 hours every week". */
  owes: string | null;
}

/** Find a name or number: everyone while nothing is typed. */
export function findStudyCandidates(
  people: readonly StudyCandidate[],
  query: string,
): StudyCandidate[] {
  const trimmed = query.trim();
  const typed = foldForSearch(trimmed);
  if (!typed) return [...people];
  const digits = /^#?\s*(\d+)$/.exec(trimmed)?.[1];
  const place = digits === undefined ? null : Number(digits);
  return people.filter((person) =>
    place !== null
      ? person.place === place
      : foldForSearch(person.name).includes(typed),
  );
}

/** The groups one press picks: New members, then Everyone. */
export function studyPickGroups(
  people: readonly StudyCandidate[],
  picked: ReadonlySet<string>,
): { key: "new" | "everyone"; label: string; count: number; on: boolean }[] {
  const group = (
    key: "new" | "everyone",
    label: string,
    members: readonly StudyCandidate[],
  ) => ({
    key,
    label,
    count: members.length,
    on: members.length > 0 && members.every((m) => picked.has(m.userId)),
  });
  const fresh = people.filter((person) => person.newMember);
  return [
    ...(fresh.length > 0 ? [group("new", WORDS.newMembers, fresh)] : []),
    ...(people.length > 0 ? [group("everyone", WORDS.everyone, people)] : []),
  ];
}

/** Who is picked after a press on a group: all of it, or none of it. */
export function toggleStudyGroup(
  people: readonly StudyCandidate[],
  picked: ReadonlySet<string>,
  key: "new" | "everyone",
): ReadonlySet<string> {
  const members = people.filter((p) => key === "everyone" || p.newMember);
  const next = new Set(picked);
  const all = members.every((member) => next.has(member.userId));
  for (const { userId } of members) {
    if (all) next.delete(userId);
    else next.add(userId);
  }
  return next;
}

// ── The solo timer ──────────────────────────────────────────────────────

/**
 * How long a running timer has run, in whole seconds: from the server's own
 * start, so it is right after the app was closed, and never past where the
 * server stops it.
 */
export function studyTimerSeconds(startedAt: string, now: number): number {
  const seconds = Math.floor((now - Date.parse(startedAt)) / 1000);
  if (!Number.isFinite(seconds)) return 0;
  return Math.min(Math.max(0, seconds), STUDY_TIMER_MAX_MINUTES * 60);
}

/** Whether the timer has reached the length the server stops it at. */
export function studyTimerFull(startedAt: string, now: number): boolean {
  return studyTimerSeconds(startedAt, now) >= STUDY_TIMER_MAX_MINUTES * 60;
}

/** "0:42:10": hours are always shown, as the timer runs into them. */
export function studyClock(seconds: number): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${Math.floor(seconds / 3600)}:${pad(Math.floor((seconds % 3600) / 60))}:${pad(seconds % 60)}`;
}

/** "Since 7:15 PM", with the day when it began before today. */
export function studySince(startedAt: string, now: Date): string {
  const at = new Date(startedAt);
  if (Number.isNaN(at.getTime())) return "";
  const today = localIsoDate(at) === localIsoDate(now);
  return WORDS.since(
    today
      ? formatTimeOfDay(at)
      : `${formatDayWords(at, now)} at ${formatTimeOfDay(at)}`,
  );
}

// ── Next sessions ───────────────────────────────────────────────────────

/** How many of the coming study events the member's page lists. */
export const NEXT_STUDY_SESSIONS_SHOWN = 3;
