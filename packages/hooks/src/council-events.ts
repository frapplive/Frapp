import { localDateTimeToIso } from "@repo/chat-core/dispatch";
import { EVENT_FORM_WORDS } from "@repo/chat-core/event-form";
import { eventQuickDraftFrom } from "@repo/chat-core/event-quick-draft";
import type { components } from "@repo/api-sdk";
import {
  formatTimeOfDay,
  formatWeekdayDay,
  localClock,
  localIsoDate,
  parseInstant,
} from "@repo/formatting";
import {
  COUNCIL_EVENT_NUMBER_MAX,
  COUNCIL_EVENT_ROLE_STARTS,
  COUNCIL_EVENT_ROLES_MAX,
  councilEventNeed,
  councilEventRoles,
  joinNames,
  type CouncilEventNeed,
  type CouncilEventNeedKind,
} from "@repo/validation";

/**
 * A council's events (#8909, `spec/behavior/council-events.md`): the words,
 * lines and form both sides read, on web and the phone. The council's own
 * screens are `use-council-events.ts`, a chapter's `use-council-visits.ts`.
 */
export type CouncilEventRow = components["schemas"]["CouncilEventRowDto"];
export type CouncilEventDetail = components["schemas"]["CouncilEventDetailDto"];
export type CouncilEventChapter =
  components["schemas"]["CouncilEventChapterDto"];
export type CouncilEventChapterDetail =
  components["schemas"]["CouncilEventChapterDetailDto"];
export type CouncilEventPerson = components["schemas"]["CouncilEventPersonDto"];
export type CouncilEventSheetRow =
  components["schemas"]["CouncilEventSheetRowDto"];

export const COUNCIL_EVENT_WORDS = {
  // The calendar
  event: "event",
  views: "Calendar views",
  upcoming: "Upcoming",
  past: "Past",
  loading: "Loading the calendar",
  cantLoad: "The calendar didn't load",
  noneUpcoming: "Nothing is coming up",
  nonePast: "Nothing has happened yet",
  noAccess: "Your council's officers can open the calendar for you",
  councilOnly: "Council only",
  // The form
  newTitle: "New event",
  editTitle: "Edit event",
  create: "Create",
  save: "Save",
  name: "Event name",
  chapters: "Chapters",
  allChapters: (count: number) =>
    count === 1 ? "1 chapter" : `All ${count.toLocaleString()} chapters`,
  allChaptersShort: "All chapters",
  someChapters: (count: number) =>
    count === 1 ? "1 chapter" : `${count.toLocaleString()} chapters`,
  findChapter: "Find a chapter",
  eachSends: "Each sends",
  anyone: "Anyone",
  number: "Number",
  percent: "Percent",
  roles: "Roles",
  people: "people",
  ofMembers: "% of active members",
  addRole: "Add",
  findRole: "Find or type a role",
  removeRole: (role: string) => `Remove ${role}`,
  numberNeeded: "Number needed",
  percentNeeded: "Percent needed",
  roleNeeded: "Role needed",
  nothingChanged: "Nothing changed",
  createFailed: "Couldn't create the event",
  saveFailed: "That change wasn't saved",
  created: (name: string) => `${name} is on the calendar`,
  saved: "Saved",
  // One event
  eventLoading: "Loading the event",
  eventCantLoad: "The event didn't load",
  gone: "This event isn't on the calendar any more",
  short: "Short",
  full: "Full",
  came: (count: string) => `${count} came`,
  hereCount: (count: string) => `${count} here`,
  edit: "Edit",
  delete: "Delete event",
  deleteTitle: (name: string) => `Delete ${name}?`,
  deleteLine: "It comes off every chapter's calendar.",
  deleteUsedLine:
    "It comes off every chapter's calendar, and everyone who checked in is deleted with it.",
  deleteFailed: "Couldn't delete the event",
  // Check-in
  checkIn: "Check-in",
  checkInOpen: "Check-in is open",
  checkInClosed: "Check-in is closed",
  checkInFailed: "Check-in didn't change",
  showCode: "Show the code full screen",
  showCodeShort: "Show the code",
  codeNotOpened: "The code didn't open",
  copyLink: "Copy link",
  forSlide: "For a slide",
  picture: "Download picture",
  sharePicture: "Share picture",
  noInternet: "No internet",
  linksFailed: "The links didn't load",
  linkCopied: "Link copied",
  linkNotCopied: "The link wasn't copied",
  pictureFailed: "The picture wasn't saved",
  // One chapter at it
  chapterGone: "This chapter isn't on the event any more",
  chapterCantLoad: "The chapter's names didn't load",
  nobodyYet: "Nobody yet",
  nobodyCame: "Nobody came",
  typed: "Typed",
  removeName: "Remove name",
  removeNameTitle: (name: string) => `Remove ${name}?`,
  removeNameLine: "They typed their name in, so they can check in again.",
  remove: "Remove",
  removeFailed: "Couldn't remove the name",
  semester: "This semester",
  semesterFull: (full: number, of: number) =>
    `${full.toLocaleString()} of ${of.toLocaleString()} events full`,
  // Download
  download: "Download",
  downloadFailed: "The names didn't download",
  exportFile: "sign-in sheet",
} as const;

export const COUNCIL_EVENT_VIEWS = [
  { value: "upcoming", label: COUNCIL_EVENT_WORDS.upcoming },
  { value: "past", label: COUNCIL_EVENT_WORDS.past },
] as const;
export type CouncilEventView = (typeof COUNCIL_EVENT_VIEWS)[number]["value"];

export const COUNCIL_EVENT_NEED_OPTIONS = [
  { value: "anyone", label: COUNCIL_EVENT_WORDS.anyone },
  { value: "number", label: COUNCIL_EVENT_WORDS.number },
  { value: "percent", label: COUNCIL_EVENT_WORDS.percent },
  { value: "roles", label: COUNCIL_EVENT_WORDS.roles },
] as const satisfies readonly {
  value: CouncilEventNeedKind;
  label: string;
}[];

// Lines --------------------------------------------------------------------------

/** "Tuesday, February 2, 7:00 PM". */
export function councilEventWhen(
  startsAt: string,
  now: Date = new Date(),
): string {
  const start = parseInstant(startsAt);
  const day = start ? formatWeekdayDay(start, now) : null;
  return start && day ? `${day}, ${formatTimeOfDay(start)}` : "";
}

/** "Tuesday, February 2", for an event that is over. */
export function councilEventDay(
  startsAt: string,
  now: Date = new Date(),
): string {
  return formatWeekdayDay(startsAt, now) ?? "";
}

export function councilEventOver(
  event: { ends_at: string },
  now: Date,
): boolean {
  const end = parseInstant(event.ends_at);
  return end !== null && end.getTime() <= now.getTime();
}

/** How long after it ends an event still offers Check-in, for a code shown last. */
const CHECK_IN_OFFERED_AFTER_MS = 3 * 60 * 60_000;

/** Whether an officer can still open check-in, or close it. */
export function councilCheckInOffered(
  event: { ends_at: string; check_in_open: boolean },
  now: Date,
): boolean {
  return (
    event.check_in_open ||
    now.getTime() < Date.parse(event.ends_at) + CHECK_IN_OFFERED_AFTER_MS
  );
}

const LIVE_POLL_MS = 5_000;
const WAITING_POLL_MS = 20_000;
const WAIT_FROM_MS = 60 * 60_000;

/**
 * How soon an open page reads its event again: often while people check in,
 * now and then around its time, so it goes live by itself, and otherwise not
 * before that.
 */
export function councilEventPollMs(
  event:
    { starts_at: string; ends_at: string; check_in_open: boolean } | undefined,
  now: number,
): number | false {
  if (!event) return false;
  if (event.check_in_open) return LIVE_POLL_MS;
  if (!councilCheckInOffered(event, new Date(now))) return false;
  const wait = Date.parse(event.starts_at) - WAIT_FROM_MS - now;
  return Math.min(Math.max(wait, WAITING_POLL_MS), WAIT_FROM_MS);
}

/** Whether the event is asked of any chapter at all. */
export function isCouncilOnly(event: { chapter_ids: string[] | null }) {
  return event.chapter_ids !== null && event.chapter_ids.length === 0;
}

function rolesWord(count: number): string {
  return count === 1 ? "1 role" : `${count.toLocaleString()} roles`;
}

/** What the calendar's row says at its end: "Council only", "80%", "8 each". */
export function councilEventAsk(
  event: CouncilEventNeed & { chapter_ids: string[] | null },
): string | null {
  if (isCouncilOnly(event)) return COUNCIL_EVENT_WORDS.councilOnly;
  switch (event.need_kind) {
    case "anyone":
      return null;
    case "number":
      return `${(event.need_value ?? 0).toLocaleString()} each`;
    case "percent":
      return `${event.need_value ?? 0}%`;
    case "roles":
      return rolesWord(event.need_roles.length);
  }
}

/** The event page's line: "Union 214 · 8 from each chapter". */
export function councilEventFacts(
  event: CouncilEventNeed & {
    chapter_ids: string[] | null;
    location: string | null;
  },
): string {
  const ask = isCouncilOnly(event)
    ? COUNCIL_EVENT_WORDS.councilOnly
    : event.need_kind === "number"
      ? `${(event.need_value ?? 0).toLocaleString()} from each chapter`
      : event.need_kind === "percent"
        ? `${event.need_value ?? 0}% of each chapter`
        : event.need_kind === "roles"
          ? joinNames(event.need_roles)
          : null;
  return [event.location?.trim(), ask].filter(Boolean).join(" · ");
}

export type CouncilEventMonth = {
  key: string;
  /** "January", with the year outside this one. */
  title: string;
  events: CouncilEventRow[];
};

/** The calendar's list, by month: what is ahead soonest first, or the past newest first. */
export function councilEventMonths(
  events: readonly CouncilEventRow[],
  view: CouncilEventView,
  now: Date,
): CouncilEventMonth[] {
  const past = view === "past";
  const shown = events
    .filter((event) => councilEventOver(event, now) === past)
    .sort((a, b) => {
      const by = Date.parse(a.starts_at) - Date.parse(b.starts_at);
      return past ? -by : by;
    });
  const months: CouncilEventMonth[] = [];
  for (const event of shown) {
    const start = parseInstant(event.starts_at);
    if (!start) continue;
    const key = localIsoDate(start).slice(0, 7);
    const last = months.at(-1);
    if (last?.key === key) last.events.push(event);
    else {
      months.push({
        key,
        title: start.toLocaleDateString(undefined, {
          month: "long",
          ...(start.getFullYear() === now.getFullYear()
            ? {}
            : { year: "numeric" }),
        }),
        events: [event],
      });
    }
  }
  return months;
}

// Counts -------------------------------------------------------------------------

export type CouncilEventStanding = "full" | "short" | "open";

/**
 * How a chapter stands: `full` once it sent what was asked, `short` when the
 * event is over and it didn't, `open` while there is still time. An event
 * asking for nobody in particular, or one that never opened check-in, has no
 * standing.
 */
export function councilChapterStandingAt(
  chapter: { needed: number; here: number },
  event: { ends_at: string; check_in_open: boolean; check_in_used: boolean },
  now: Date,
): CouncilEventStanding | null {
  if (chapter.needed === 0) return null;
  if (chapter.here >= chapter.needed) return "full";
  if (councilEventOver(event, now) && !event.check_in_open) {
    return event.check_in_used ? "short" : null;
  }
  return "open";
}

/** "3 of 8", or "5" where nobody in particular was asked. */
export function councilCount(count: { needed: number; here: number }): string {
  return count.needed === 0
    ? count.here.toLocaleString()
    : `${count.here.toLocaleString()} of ${count.needed.toLocaleString()}`;
}

/** How much of what was asked is here, from 0 to 1, for its bar. */
export function councilShare(count: { needed: number; here: number }): number {
  return count.needed === 0 ? 0 : Math.min(1, count.here / count.needed);
}

/**
 * The event page's headline: what every chapter was asked for together, a
 * chapter that sent more than it was asked counting only for its own share.
 */
export function councilEventTotal(event: CouncilEventDetail): {
  needed: number;
  here: number;
} {
  const needed = event.chapters.reduce((sum, each) => sum + each.needed, 0);
  if (needed === 0) return { needed: 0, here: event.people };
  return {
    needed,
    here: event.chapters.reduce(
      (sum, each) => sum + Math.min(each.here, each.needed),
      0,
    ),
  };
}

export type CouncilEventChapterGroup = {
  key: "chapters" | "short" | "full";
  title: string;
  chapters: CouncilEventChapter[];
};

/**
 * The event page's chapters. While it runs, the ones still short come first,
 * each by name, so a row moves once, when its chapter is full. Once it is
 * over, Short and Full.
 */
export function councilEventChapterGroups(
  event: CouncilEventDetail,
  now: Date,
): CouncilEventChapterGroup[] {
  const chapters = [...event.chapters].sort((a, b) =>
    a.name.localeCompare(b.name),
  );
  const at = (standing: CouncilEventStanding) =>
    chapters.filter(
      (chapter) => councilChapterStandingAt(chapter, event, now) === standing,
    );
  const short = at("short");
  const full = at("full");
  if (short.length + full.length === chapters.length && short.length > 0) {
    return [
      {
        key: "short" as const,
        title: COUNCIL_EVENT_WORDS.short,
        chapters: short,
      },
      { key: "full" as const, title: COUNCIL_EVENT_WORDS.full, chapters: full },
    ].filter((group) => group.chapters.length > 0);
  }
  if (chapters.length === 0) return [];
  return [
    {
      key: "chapters",
      title: COUNCIL_EVENT_WORDS.chapters,
      chapters: [
        ...chapters.filter((chapter) => !full.includes(chapter)),
        ...full,
      ],
    },
  ];
}

/** A chapter's semester: the events that asked something of it, and how many it filled. */
export function councilSemester(
  detail: CouncilEventChapterDetail,
): { full: number; events: CouncilEventChapterDetail["semester"] } | null {
  const asked = detail.semester.filter((event) => event.needed > 0);
  if (asked.length === 0) return null;
  return {
    full: asked.filter((event) => event.here >= event.needed).length,
    events: asked,
  };
}

/** Under a person's name: the roles they answer for here, else their title. */
export function councilPersonLine(person: {
  roles: readonly string[];
  title?: string | null;
}): string | null {
  return person.roles.length > 0
    ? joinNames(person.roles)
    : (person.title ?? null);
}

/** Download: one row per person, by chapter and then by when they came. */
export function councilSheetRows(
  people: readonly CouncilEventSheetRow[],
  event: Pick<CouncilEventDetail, "chapters">,
): Record<string, string>[] {
  const names = new Map(event.chapters.map((each) => [each.id, each.name]));
  return [...people]
    .map((person) => ({
      person,
      chapter: names.get(person.chapter_id) ?? "",
    }))
    .sort(
      (a, b) =>
        a.chapter.localeCompare(b.chapter) ||
        a.person.checked_in_at.localeCompare(b.person.checked_in_at),
    )
    .map(({ person, chapter }) => ({
      Chapter: chapter,
      Name: person.name,
      Role: person.roles.join(", "),
      "Checked in": formatTimeOfDay(person.checked_in_at),
      Typed: person.typed ? "Yes" : "",
    }));
}

// The form -----------------------------------------------------------------------

export interface CouncilEventDraft {
  name: string;
  /** `YYYY-MM-DD` and `HH:MM`, on the officer's own clock. */
  date: string;
  startTime: string;
  endDate: string;
  endTime: string;
  location: string;
  /** Every chapter (`null`), some, or none: the council's own meeting. */
  chapterIds: string[] | null;
  needKind: CouncilEventNeedKind;
  /** As typed. Each kind keeps its own, so switching back finds it. */
  number: string;
  percent: string;
  roles: string[];
  description: string;
}

export function newCouncilEventDraft(
  now: Date = new Date(),
): CouncilEventDraft {
  const { date, startTime, endTime } = eventQuickDraftFrom({}, now);
  return {
    name: "",
    date,
    startTime,
    endDate: date,
    endTime,
    location: "",
    chapterIds: null,
    needKind: "anyone",
    number: "",
    percent: "",
    roles: [],
    description: "",
  };
}

export function councilEventDraftOf(event: CouncilEventRow): CouncilEventDraft {
  const start = new Date(event.starts_at);
  const end = new Date(event.ends_at);
  const value = (kind: CouncilEventNeedKind) =>
    event.need_kind === kind ? String(event.need_value ?? "") : "";
  return {
    name: event.name,
    date: localIsoDate(start),
    startTime: localClock(start),
    endDate: localIsoDate(end),
    endTime: localClock(end),
    location: event.location ?? "",
    chapterIds: event.chapter_ids,
    needKind: event.need_kind,
    number: value("number"),
    percent: value("percent"),
    roles: [...event.need_roles],
    description: event.description ?? "",
  };
}

function needOf(draft: CouncilEventDraft): CouncilEventNeed | null {
  // A council's own meeting asks nothing of anyone.
  const kind = draft.chapterIds?.length === 0 ? "anyone" : draft.needKind;
  const typed = kind === "number" ? draft.number : draft.percent;
  return councilEventNeed({
    need_kind: kind,
    need_value: typed.trim() ? Number(typed) : null,
    need_roles: draft.roles,
  });
}

/** Why Create or Save waits, in two words, or `null`. */
export function councilEventUnmet(draft: CouncilEventDraft): string | null {
  if (!draft.name.trim()) return EVENT_FORM_WORDS.nameNeeded;
  if (!draft.date || !draft.startTime || !draft.endTime) {
    return EVENT_FORM_WORDS.timeNeeded;
  }
  if (needOf(draft)) return null;
  switch (draft.needKind) {
    case "number":
      return COUNCIL_EVENT_WORDS.numberNeeded;
    case "percent":
      return COUNCIL_EVENT_WORDS.percentNeeded;
    default:
      return COUNCIL_EVENT_WORDS.roleNeeded;
  }
}

export type CouncilEventBody = components["schemas"]["SaveCouncilEventDto"];

export type CouncilEventCheck =
  | { ok: true; body: CouncilEventBody }
  | { ok: false; field: "when"; problem: string };

/**
 * The draft as the body Create and Save send, or what is wrong with its
 * times. `now` for a new event, which can't start in the past.
 */
export function checkCouncilEvent(
  draft: CouncilEventDraft,
  now: Date | null,
): CouncilEventCheck {
  const refuse = (problem: string): CouncilEventCheck => ({
    ok: false,
    field: "when",
    problem,
  });
  const starts = localDateTimeToIso(draft.date, draft.startTime);
  const ends = localDateTimeToIso(draft.endDate, draft.endTime);
  const need = needOf(draft);
  if (!starts || !ends || !need) return refuse(EVENT_FORM_WORDS.needsTime);
  if (Date.parse(ends) <= Date.parse(starts)) {
    return refuse(EVENT_FORM_WORDS.endsFirst);
  }
  if (now && Date.parse(starts) < now.getTime()) {
    return refuse(EVENT_FORM_WORDS.startPassed);
  }
  return {
    ok: true,
    body: {
      name: draft.name.trim(),
      description: draft.description.trim() || null,
      location: draft.location.trim() || null,
      starts_at: starts,
      ends_at: ends,
      chapter_ids: draft.chapterIds,
      ...need,
    },
  };
}

/** What the box for a number or a percent takes. */
export const COUNCIL_NEED_MAX = {
  number: COUNCIL_EVENT_NUMBER_MAX,
  percent: 100,
} as const;

/** The roles Add offers: the usual ones not picked yet, and what was typed. */
export function councilRoleOffers(
  picked: readonly string[],
  query: string,
): string[] {
  if (picked.length >= COUNCIL_EVENT_ROLES_MAX) return [];
  const has = (role: string, among: readonly string[]) =>
    among.some((each) => each.toLowerCase() === role.toLowerCase());
  const typed = councilEventRoles([query])[0];
  const starts = COUNCIL_EVENT_ROLE_STARTS.filter(
    (role) =>
      !has(role, picked) &&
      role.toLowerCase().includes((typed ?? "").toLowerCase()),
  );
  return typed && !has(typed, picked) && !has(typed, starts)
    ? [...starts, typed]
    : starts;
}

/** The two answers on the Chapters list that aren't a chapter. */
export const COUNCIL_CHAPTERS_ALL = "all";
export const COUNCIL_CHAPTERS_NONE = "none";

/** Whether a row of the Chapters list is ticked. */
export function isCouncilChapterPicked(
  chapterIds: readonly string[] | null,
  value: string,
): boolean {
  if (value === COUNCIL_CHAPTERS_ALL) return chapterIds === null;
  if (value === COUNCIL_CHAPTERS_NONE) return chapterIds?.length === 0;
  return chapterIds?.includes(value) ?? false;
}

/**
 * The chapters after a press on the list. A chapter pressed while everyone is
 * asked narrows it to that one, and taking the last one back asks everyone
 * again, so a council's own meeting is only ever picked by name.
 */
export function councilChaptersPressed(
  chapterIds: string[] | null,
  value: string,
): string[] | null {
  if (value === COUNCIL_CHAPTERS_ALL) return null;
  if (value === COUNCIL_CHAPTERS_NONE) return [];
  const held = chapterIds ?? [];
  if (!held.includes(value)) return [...held, value];
  const left = held.filter((id) => id !== value);
  return left.length > 0 ? left : null;
}

/** What the Chapters control says for a draft. */
export function councilChaptersPicked(
  chapterIds: readonly string[] | null,
  count: number | null,
): string {
  if (chapterIds === null) {
    return count === null
      ? COUNCIL_EVENT_WORDS.allChaptersShort
      : COUNCIL_EVENT_WORDS.allChapters(count);
  }
  return chapterIds.length === 0
    ? COUNCIL_EVENT_WORDS.councilOnly
    : COUNCIL_EVENT_WORDS.someChapters(chapterIds.length);
}
