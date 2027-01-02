/**
 * Your Profile's Points and Hours tabs in the new Frapp (#6454 step 3D6,
 * #7438; boards R9bRecord, R9bHours, R15Profile, R9bPhones): the words both
 * apps show and the lines they draw, so web's pane
 * (`apps/web/frapp/profile/`) and the phone's tab
 * (`apps/mobile/frapp/profile/`) say the same thing in the same order.
 *
 * Pure: the reads are the existing hooks (`useMyPoints`,
 * `useActivityStanding`, `useServiceEntries`), and everything here turns
 * their bodies into what a row says. The Study side's rows are
 * `study-hours.ts`.
 */
import { codeOf, statusOf } from "@repo/api-sdk";
import type { TicketColour } from "@repo/theme/paper";
import {
  formatDay,
  formatDayStub,
  formatStubYear,
  formatWeekdayDay,
  localIsoDate,
} from "@repo/formatting";
import {
  DEFAULT_POINT_WORDS,
  meetingRecordingLengthLabel,
  pointCategoryColor,
  pointRowText,
  pointWord,
  POINTS_PERIOD_LABELS,
  pointsTitle,
  SERVICE_RECEIPT_REQUIRED_CODE,
  signedPoints,
  type PointCategoryColor,
  type PointWords,
  type StatusSymbolName,
} from "@repo/validation";
import type { ActivityStanding } from "./activity-standing";
import { onFirstTry } from "./first-try";
import { isRecord, num, records, str } from "./narrow";

export const PROFILE_RECORDS_WORDS = {
  // Points (R9bRecord), each in the chapter's own word (#7551).
  pointsUnit: (count: number, words: PointWords) => pointWord(count, words),
  thisSemester: POINTS_PERIOD_LABELS.semester,
  history: "History",
  loadingPoints: (words: PointWords) => `Loading your ${words.points}`,
  pointsFailed: (words: PointWords) => `Your ${words.points} didn't load`,
  /** Under your name, where both are missing. */
  pointsAndHoursFailed: (words: PointWords) =>
    `Your ${words.points} and hours didn't load`,
  // Another member's, on their page (3D7, #7439).
  theirPointsLoading: (words: PointWords) => `Loading their ${words.points}`,
  theirPointsFailed: (words: PointWords) => `Their ${words.points} didn't load`,
  // Hours (R9bHours, R15Profile).
  serviceHours: "service hours",
  serviceHour: "service hour",
  /** The number's label under your name (Paul, 2026-12-14). */
  serviceHoursTitle: "Service hours",
  studyHoursTitle: "Study hours",
  studyHour: "study hour",
  studyHours: "study hours",
  hoursViews: "Service or study",
  service: "Service",
  study: "Study",
  logHours: "Log hours",
  loadingHours: "Loading your hours",
  hoursFailed: "Your hours didn't load",
  // The words a status symbol shows on hover or tap.
  approved: "Approved",
  waiting: "Waiting for approval",
  notApproved: "Not approved",
  // One service entry, opened (R15Profile).
  entryTitle: "Service entry",
  proof: "Proof",
  viewProof: "View proof",
  logAgain: "Log it again",
  withdraw: "Withdraw",
  withdrawTitle: "Withdraw these hours?",
  withdrawLine: "They come off the list waiting for approval.",
  withdrawn: "Hours withdrawn",
  withdrawFailed: "Your hours weren't withdrawn",
  proofFailed: "The proof didn't open.",
  entryGone: "This entry isn't here anymore.",
  // Log hours (R15Profile, "Logging hours").
  logTitle: "Log service hours",
  what: "What you did",
  day: "Day",
  howLong: "How long",
  hours: "Hours",
  minutes: "Minutes",
  hoursChoice: (count: number) => `${count} ${count === 1 ? "hour" : "hours"}`,
  minutesChoice: (count: number) =>
    `${count} ${count === 1 ? "minute" : "minutes"}`,
  addProof: "Add a photo or a file",
  addPhoto: "Add a photo",
  removeProof: "Remove proof",
  required: "Required",
  send: "Send for approval",
  cancel: "Cancel",
  unmetWhat: "Details needed",
  unmetHowLong: "Add how long first",
  unmetProof: "Proof needed",
  sent: "Hours sent for approval",
  sendFailed: "Your hours weren't sent",
  proofTooLarge: "That file is too large",
  proofWrongType: "Use a photo (JPG, PNG, GIF, WebP) or a PDF.",
} as const;

const WORDS = PROFILE_RECORDS_WORDS;

/** The card each of your records is cut from: points, service and study. */
export const RECORD_COLORS = {
  points: "amber",
  service: "coral",
  study: "teal",
} as const satisfies Record<string, TicketColour>;

// ── The numbers under your name (Paul, 2026-12-14) ─────────────────────

/** One of the numbers under your name: what it says, and what it opens. */
export interface ProfileFigure {
  /** "120", "6.5". */
  figure: string;
  /** "Points" in the chapter's word, "Service hours" or "Study hours". */
  label: string;
  /** "120 points", "6.5 service hours", for a screen reader. */
  spoken: string;
}

type FirstTry = Parameters<typeof onFirstTry>[0];

/**
 * Which parts of your own Profile are still on their way, on both apps. The
 * numbers land together, and so do the card's rows, so none of them
 * pushes the others down; a read that failed or can't be sent holds nothing.
 */
export function ownProfileComing(reads: {
  /** The chapter's modules, which say whether each number is there. */
  modules: string;
  points: FirstTry;
  standing: FirstTry;
  directory: { coming: boolean };
  member: FirstTry;
  details: { coming: boolean };
  status: { coming: boolean };
}): { nameComing: boolean; figuresComing: boolean; cardComing: boolean } {
  const memberComing = reads.directory.coming || onFirstTry(reads.member);
  return {
    // The whole card at once: a status or a role that landed after the name
    // would grow it, and move everything under it.
    nameComing: memberComing || reads.status.coming,
    figuresComing:
      reads.modules === "loading" ||
      onFirstTry(reads.points) ||
      onFirstTry(reads.standing),
    cardComing: memberComing || reads.details.coming,
  };
}

/**
 * The numbers under your name on your Profile, phone and web (Paul,
 * 2026-12-14, "Two numbers that open pages", replacing the About / Points /
 * Hours switch; study hours joined them with #8758): your points this
 * semester, the number the Points page leads with (`pointsRecord`), then
 * your service and study hours, the two Hours leads with
 * (`hoursHeadlines`). Each is `null` where its module is off or its read
 * hasn't answered, so the page leaves it out rather than drawing a zero it
 * doesn't know; `useFiguresFailed` says which didn't load.
 */
export function profileFigures(input: {
  points: { on: boolean; data: unknown };
  hours: { on: boolean; standing: ActivityStanding | undefined };
  words?: PointWords;
}): {
  points: ProfileFigure | null;
  hours: ProfileFigure | null;
  study: ProfileFigure | null;
} {
  const words = input.words ?? DEFAULT_POINT_WORDS;
  // The balance alone: `pointsRecord` would also word and sort every line.
  const balance =
    input.points.on && isRecord(input.points.data)
      ? num(input.points.data, "balance")
      : null;
  const heads = input.hours.on ? hoursHeadlines(input.hours.standing) : null;
  const service = heads?.service;
  return {
    points:
      balance === null
        ? null
        : {
            figure: balance.toLocaleString("en-US"),
            label: pointsTitle(words),
            spoken: `${balance.toLocaleString("en-US")} ${WORDS.pointsUnit(balance, words)}`,
          },
    hours: service
      ? {
          figure: service.figure,
          label: WORDS.serviceHoursTitle,
          spoken: `${service.figure} ${service.figure === "1" ? WORDS.serviceHour : WORDS.serviceHours}`,
        }
      : null,
    study: heads?.study
      ? {
          figure: heads.study.figure,
          label: WORDS.studyHoursTitle,
          spoken: heads.study.spoken,
        }
      : null,
  };
}

// ── Which tabs ──────────────────────────────────────────────────────────

export type ProfileTab = "about" | "points" | "hours";

/**
 * The tabs your Profile draws, in the boards' order: About, then Points and
 * Hours only where the chapter uses them (R9bRecord's note: "A tab shows
 * only when the chapter uses it"). Until the modules are known, About alone.
 */
export function profileTabs(on: {
  points: boolean;
  hours: boolean;
}): ProfileTab[] {
  const tabs: ProfileTab[] = ["about"];
  if (on.points) tabs.push("points");
  if (on.hours) tabs.push("hours");
  return tabs;
}

/**
 * The doors an address opens your Profile on (`?open=` on web, the same
 * route parameter on the phone), where the old `/points`, `/service` and
 * `/study` pages went (3D7, #7439).
 */
const PROFILE_DOORS = ["points", "service", "study"] as const;
export type ProfileDoor = (typeof PROFILE_DOORS)[number];

/** The view of the Hours tab: Service or Study. */
export type HoursView = "service" | "study";

/** Where a Profile address opens: the tab, its Hours view, and Log hours. */
export interface ProfileOpening {
  tab: ProfileTab;
  /** The Hours tab's view, when the door names one. */
  hoursView: HoursView | null;
  /** New's Log hours (`open=service&new=1`): open the form, once. */
  logHours: boolean;
}

/** The door an address value names, or `null` for none or an unknown one. */
export function profileDoorOf(
  value: string | null | undefined,
): ProfileDoor | null {
  return (PROFILE_DOORS as readonly string[]).includes(value ?? "")
    ? (value as ProfileDoor)
    : null;
}

/**
 * What a Profile address opens (3D7, #7439): `points` the Points tab,
 * `service` and `study` the Hours tab on that view, and `service` with New's
 * mark (`new`, any value) Log hours too. Nothing, or a value no door has,
 * is About. A tab the chapter turned off falls back to About where it is
 * drawn (`profileTabs`), so this never reads the modules.
 */
export function profileOpening(
  open: string | null | undefined,
  newMark?: string | null,
): ProfileOpening {
  const door = profileDoorOf(open);
  if (door === "points") {
    return { tab: "points", hoursView: null, logHours: false };
  }
  if (door === "service" || door === "study") {
    return {
      tab: "hours",
      hoursView: door,
      logHours: door === "service" && Boolean(newMark),
    };
  }
  return { tab: "about", hoursView: null, logHours: false };
}

/**
 * The door that names a tab (and the Hours tab's view) in the address, so a
 * reload or Back lands where the member was: `null` for About.
 */
export function profileDoorFor(
  tab: ProfileTab,
  hoursView: HoursView = "service",
): ProfileDoor | null {
  if (tab === "points") return "points";
  if (tab === "hours") return hoursView;
  return null;
}

// ── Durations and figures ───────────────────────────────────────────────

/** "1 hour 30 minutes", "2 hours", "40 minutes": a duration in words. */
export function durationWords(minutes: number): string {
  return meetingRecordingLengthLabel(Math.max(0, minutes) * 60);
}

/** Hours as a figure, to a tenth when it has one: `180` → "3", `390` → "6.5". */
export function hoursFigure(minutes: number): string {
  const tenths = Math.round(Math.max(0, minutes) / 6);
  return tenths % 10 === 0 ? String(tenths / 10) : (tenths / 10).toFixed(1);
}

/**
 * Time studied as hours, to a tenth and never rounded up: 112 minutes is
 * "1.8", so what is still short never reads as done.
 */
export function studyFigure(minutes: number): string {
  return String(Math.floor(Math.max(0, minutes) / 6) / 10);
}

/** Study hours owed, exactly as they were set: 90 is "1.5", 75 is "1.25". */
export function studyOwedFigure(minutes: number): string {
  return String(Math.round((Math.max(0, minutes) / 60) * 100) / 100);
}

/**
 * What is done of an amount owed: to a tenth like any time studied, but never
 * less than the amount once it is done, so 75 of 75 minutes is "1.25 of 1.25".
 */
export function studyDoneFigure(done: number, owed: number): string {
  const figure = studyFigure(done);
  const whole = studyOwedFigure(owed);
  return done >= owed && Number(figure) < Number(whole) ? whole : figure;
}

// ── Points (R9bRecord) ──────────────────────────────────────────────────

/** What a line's points were for, where that has a page of its own. */
export type PointSource = { kind: "event" | "task" | "service"; id: string };

const POINT_SOURCES = [
  ["event", "event_id"],
  ["task", "task_id"],
  ["service", "service_entry_id"],
] as const satisfies readonly [PointSource["kind"], string][];

function pointSourceOf(metadata: unknown): PointSource | null {
  if (!isRecord(metadata)) return null;
  for (const [kind, key] of POINT_SOURCES) {
    const id = str(metadata, key);
    if (id) return { kind, id };
  }
  return null;
}

export interface PointLine {
  id: string;
  /** The reason, or the category when there is none. */
  title: string;
  /** "Attendance", with the year of one from long ago. */
  meta: string;
  /** The day it was given, on its kind's color. */
  day: { month: string; date: string };
  color: PointCategoryColor;
  /** "+10", "-5". */
  amount: string;
  /** Taken away, for the amount's colour. */
  negative: boolean;
  /** `null` for an officer's adjustment, whose reason is the whole of it. */
  source: PointSource | null;
  /** For a screen reader: "Chapter meeting, Attendance · Sunday, November 29, plus 10 points". */
  spoken: string;
}

/**
 * `GET /v1/points/me`'s body as the tab draws it: the balance for the
 * window it was read with (`null` until known, never a 0 it doesn't have),
 * and every line behind it, newest first, in the words web's legacy panel
 * and the phone's Points screen title them (`pointRowText`).
 */
export function pointsRecord(
  data: unknown,
  now: Date = new Date(),
  words: PointWords = DEFAULT_POINT_WORDS,
): { balance: number | null; lines: PointLine[] } {
  if (!isRecord(data)) return { balance: null, lines: [] };
  const balance = num(data, "balance");
  const dated: { at: string; line: PointLine }[] = [];
  for (const row of records(data.transactions)) {
    const id = str(row, "id");
    const amount = num(row, "amount");
    if (!id || amount === null) continue;
    const { title, metaCategory } = pointRowText({
      description: str(row, "description"),
      category: str(row, "category"),
    });
    const createdAt = str(row, "created_at");
    const said = [
      metaCategory,
      createdAt ? formatWeekdayDay(createdAt, now) : null,
    ]
      .filter(Boolean)
      .join(" · ");
    const size = Math.abs(amount);
    dated.push({
      at: createdAt ?? "",
      line: {
        id,
        title,
        meta: [metaCategory, formatStubYear(createdAt, now)]
          .filter(Boolean)
          .join(" · "),
        day: formatDayStub(createdAt),
        color: pointCategoryColor(str(row, "category")),
        amount: signedPoints(amount),
        negative: amount < 0,
        source: pointSourceOf(row.metadata),
        spoken: `${title}${said ? `, ${said}` : ""}, ${amount < 0 ? "minus" : "plus"} ${size} ${WORDS.pointsUnit(size, words)}`,
      },
    });
  }
  dated.sort((a, b) => b.at.localeCompare(a.at));
  return { balance, lines: dated.map((entry) => entry.line) };
}

/**
 * The card at the top of Points: your number, and beside it your place where
 * the standing gives you one, or what the number covers.
 */
export function pointsTally(
  balance: number,
  place: { text: string; spoken: string } | null,
  words: PointWords = DEFAULT_POINT_WORDS,
): {
  figure: string;
  unit: string;
  name: string;
  line: string | null;
  spoken: string;
} {
  const figure = balance.toLocaleString("en-US");
  const unit = WORDS.pointsUnit(balance, words);
  const covers = WORDS.thisSemester;
  return {
    figure,
    unit,
    name: place?.text ?? covers,
    line: place ? covers : null,
    spoken: `${figure} ${unit} ${covers.toLowerCase()}${place ? `, ${place.spoken}` : ""}`,
  };
}

// ── Service entries (R9bHours, R15Profile) ──────────────────────────────

export type ServiceStatus = "PENDING" | "APPROVED" | "REJECTED";

export interface ServiceEntryModel {
  id: string;
  /** The service day, `YYYY-MM-DD`. */
  date: string;
  minutes: number;
  description: string;
  status: ServiceStatus;
  proofPath: string | null;
  reviewedBy: string | null;
  reviewComment: string | null;
  createdAt: string | null;
}

const STATUSES = new Set<string>(["PENDING", "APPROVED", "REJECTED"]);

/** One entry as `GET /v1/service-entries` sends it, or `null` when it can't be drawn. */
export function readServiceEntry(row: unknown): ServiceEntryModel | null {
  if (!isRecord(row)) return null;
  const id = str(row, "id");
  const date = str(row, "date");
  const status = str(row, "status");
  if (!id || !date || !status || !STATUSES.has(status)) return null;
  return {
    id,
    date: date.slice(0, 10),
    minutes: num(row, "duration_minutes") ?? 0,
    description: str(row, "description")?.trim() ?? "",
    status: status as ServiceStatus,
    proofPath: str(row, "proof_path"),
    reviewedBy: str(row, "reviewed_by"),
    reviewComment: str(row, "review_comment")?.trim() ?? null,
    createdAt: str(row, "created_at"),
  };
}

/** Your entries, the latest service day first (then the latest logged). */
export function serviceEntries(data: unknown): ServiceEntryModel[] {
  return records(data)
    .map(readServiceEntry)
    .filter((entry): entry is ServiceEntryModel => entry !== null)
    .sort((a, b) =>
      a.date !== b.date
        ? a.date < b.date
          ? 1
          : -1
        : (b.createdAt ?? "").localeCompare(a.createdAt ?? ""),
    );
}

/**
 * Which symbol an entry wears, and its word (MANIFEST's four
 * symbols): approved a green check, waiting a yellow clock, not approved a
 * red cross.
 */
export function serviceSymbol(status: ServiceStatus): {
  status: StatusSymbolName;
  word: string;
} {
  if (status === "APPROVED") return { status: "done", word: WORDS.approved };
  if (status === "REJECTED")
    return { status: "absent", word: WORDS.notApproved };
  return { status: "waiting", word: WORDS.waiting };
}

/** What a service row is titled: what you did, or "Service" when it says nothing. */
export function serviceEntryTitle(entry: ServiceEntryModel): string {
  return entry.description || WORDS.service;
}

/** Beside its day: "1 hour · Approved", with the year of one from long ago. */
export function serviceEntryMeta(
  entry: ServiceEntryModel,
  now: Date = new Date(),
): string {
  return [
    durationWords(entry.minutes),
    serviceSymbol(entry.status).word,
    formatStubYear(entry.date, now),
  ]
    .filter(Boolean)
    .join(" · ");
}

/** The whole row for a screen reader: "Campus cleanup, Sunday, November 22, 1 hour, Approved". */
export function serviceEntrySpoken(
  entry: ServiceEntryModel,
  now: Date = new Date(),
): string {
  return [
    serviceEntryTitle(entry),
    formatWeekdayDay(entry.date, now),
    durationWords(entry.minutes),
    serviceSymbol(entry.status).word,
  ]
    .filter(Boolean)
    .join(", ");
}

/**
 * What an opened entry says beside its state: who said no or yes, or when a
 * waiting entry was sent ("Sent Sunday, November 22"). The API keeps no
 * time of the review, so a review names its reviewer only.
 */
export function serviceStateDetail(
  entry: ServiceEntryModel,
  reviewerName: string | null,
  now: Date = new Date(),
): string | undefined {
  if (entry.status === "PENDING") {
    const sent = entry.createdAt
      ? formatWeekdayDay(entry.createdAt, now)
      : null;
    return sent ? `Sent ${sent}` : undefined;
  }
  return reviewerName ?? undefined;
}

// ── The two numbers (R15Profile) ────────────────────────────────────────

export interface HoursHeadline {
  /** "3". */
  figure: string;
  /** "Service hours this semester", or "of 5 service hours this semester". */
  says: string;
  /** How much of the goal is done, 0 to 1, where there is one. */
  share: number | null;
  /** "3 of 5 service hours". */
  spoken: string;
}

/** `what` is "service hours this semester", counting what the figure counts. */
function headline(
  figure: string,
  goal: { figure: string; share: number } | null,
  what: string,
): HoursHeadline {
  const says = goal
    ? `of ${goal.figure} ${what}`
    : `${what.charAt(0).toUpperCase()}${what.slice(1)}`;
  return {
    figure,
    says,
    share: goal ? Math.min(1, Math.max(0, goal.share)) : null,
    spoken: `${figure} ${goal ? says : what}`,
  };
}

/** Approved service hours this semester, against the chapter's goal if it set one. */
function serviceHeadline(
  service: NonNullable<ActivityStanding["service"]>,
): HoursHeadline {
  const { approved_minutes: done, goal_minutes: goal } = service;
  const figure = hoursFigure(done);
  const whole = goal != null && goal > 0 ? hoursFigure(goal) : null;
  const unit =
    (whole ?? figure) === "1" ? WORDS.serviceHour : WORDS.serviceHours;
  return headline(
    figure,
    whole !== null ? { figure: whole, share: done / goal! } : null,
    `${unit} this semester`,
  );
}

/** Half a year of days: past it, a day needs its year to be read right. */
const DUE_YEAR_AFTER_DAYS = 183;

/**
 * The day study hours are due, in `format`'s words. In December a January day
 * is plainly the next one, so its year is said only when it is over half a
 * year off: a phone's row and tile have no room for more.
 */
export function studyDueDay(
  dueOn: string,
  now: Date,
  format: (value: string, now: Date) => string | null,
): string | null {
  const due = new Date(`${dueOn}T12:00:00`);
  const days = Math.abs(due.getTime() - now.getTime()) / 86_400_000;
  return format(dueOn, days <= DUE_YEAR_AFTER_DAYS ? due : now);
}

/**
 * What you have done of the study hours you owe, or this semester's when you
 * owe none (#8758): "1.8 of 3 study hours this week", "2 of 6 study hours by
 * January 31", "12.5 study hours this semester".
 */
function studyHeadline(
  study: NonNullable<ActivityStanding["study"]>,
  now: Date,
): HoursHeadline {
  const { owed } = study;
  const figure = owed
    ? studyDoneFigure(owed.done_minutes, owed.minutes)
    : studyFigure(study.semester_minutes);
  const whole = owed ? studyOwedFigure(owed.minutes) : null;
  const due = owed?.due_on ? studyDueDay(owed.due_on, now, formatDay) : null;
  const when = !owed
    ? "this semester"
    : owed.kind === "once" && due
      ? `by ${due}`
      : "this week";
  return headline(
    figure,
    owed && whole
      ? { figure: whole, share: owed.done_minutes / owed.minutes }
      : null,
    `${(whole ?? figure) === "1" ? WORDS.studyHour : WORDS.studyHours} ${when}`,
  );
}

/**
 * The two numbers at the top of Hours, from the standing (`GET
 * /v1/activity/standing`, the read the semester's numbers already come
 * from): approved service hours this semester against the chapter's goal,
 * and your study hours against what you owe. A part the standing couldn't
 * read is `null`, and the screen leaves its number out rather than drawing
 * a zero it doesn't know.
 */
export function hoursHeadlines(
  standing: ActivityStanding | undefined,
  now: Date = new Date(),
): {
  service: HoursHeadline | null;
  study: HoursHeadline | null;
  /** "1 hour waiting for approval", or `null` with nothing waiting. */
  waiting: string | null;
} {
  const service = standing?.service ?? null;
  const study = standing?.study ?? null;
  return {
    service: service ? serviceHeadline(service) : null,
    study: study ? studyHeadline(study, now) : null,
    waiting:
      service && service.pending_minutes > 0
        ? `${durationWords(service.pending_minutes)} waiting for approval`
        : null,
  };
}

// ── Log hours (R15Profile, "Logging hours") ─────────────────────────────

/** The hours "How long" offers, 0 to 12. */
export const LOG_HOURS_CHOICES: readonly number[] = Array.from(
  { length: 13 },
  (_, index) => index,
);
/** The minutes "How long" offers. */
export const LOG_MINUTES_CHOICES: readonly number[] = [0, 15, 30, 45];

export interface LogHoursDraft {
  description: string;
  /** `YYYY-MM-DD`. */
  day: string;
  hours: number;
  minutes: number;
}

/** A new entry: today, an hour. */
export function emptyLogDraft(now: Date = new Date()): LogHoursDraft {
  return { description: "", day: localIsoDate(now), hours: 1, minutes: 0 };
}

/**
 * "Log it again" on an entry that was not approved: the same words, day and
 * length, so the way forward is to add what was missing and send. An entry
 * can't be edited (R15Profile), so this is a new one.
 */
export function logAgainDraft(entry: ServiceEntryModel): LogHoursDraft {
  const minutes = Math.max(0, Math.round(entry.minutes));
  const hours = Math.min(
    LOG_HOURS_CHOICES[LOG_HOURS_CHOICES.length - 1]!,
    Math.floor(minutes / 60),
  );
  const rest = minutes - hours * 60;
  // The nearest quarter the minutes picker offers.
  const quarter = LOG_MINUTES_CHOICES.reduce((best, choice) =>
    Math.abs(choice - rest) < Math.abs(best - rest) ? choice : best,
  );
  return {
    description: entry.description,
    day: entry.date,
    hours,
    minutes: quarter,
  };
}

function logDraftMinutes(draft: LogHoursDraft): number {
  return draft.hours * 60 + draft.minutes;
}

/**
 * Why Send can't be pressed yet, or `null`: what you did,
 * how long, and proof when the chapter asks for it.
 */
export function logHoursUnmet(
  draft: LogHoursDraft,
  proof: { required: boolean; added: boolean },
): string | null {
  if (!draft.description.trim()) return WORDS.unmetWhat;
  if (logDraftMinutes(draft) <= 0) return WORDS.unmetHowLong;
  if (proof.required && !proof.added) return WORDS.unmetProof;
  return null;
}

/** The create's body (`POST /v1/service-entries`). */
export function logHoursBody(
  draft: LogHoursDraft,
  proofPath: string | null,
): {
  date: string;
  duration_minutes: number;
  description: string;
  proof_path?: string;
} {
  return {
    date: draft.day,
    duration_minutes: logDraftMinutes(draft),
    description: draft.description.trim(),
    ...(proofPath ? { proof_path: proofPath } : {}),
  };
}

/**
 * Whether the chapter asks for proof, from its `wf_hours_receipt` workflow
 * where the config could be read (an officer), else from the API's own
 * answer: a member can't read the config (`chapter-config:view`), so for
 * them Send is greyed for proof once the API has said the chapter asks for
 * it (`SERVICE_RECEIPT_REQUIRED_CODE`), as today's phone sheet learns it.
 */
export function proofRequired(input: {
  workflows: readonly { key: string; enabled?: boolean }[] | undefined;
  refusedForProof: boolean;
}): boolean {
  if (input.refusedForProof) return true;
  const workflow = input.workflows?.find((wf) => wf.key === "wf_hours_receipt");
  return workflow?.enabled === true;
}

/**
 * Was this create refused because the chapter requires proof?
 *
 * The API says so with a 400 carrying `SERVICE_RECEIPT_REQUIRED_CODE`. The
 * code, never the message: an installed build is matched against whatever the API
 * sends for as long as it stays installed, and the message is English copy
 * that may be reworded. A member can't read the `wf_hours_receipt` workflow
 * beforehand: the chapter config route needs `chapter-config:view`.
 */
export function receiptRequiredOf(error: unknown): boolean {
  return (
    statusOf(error) === 400 && codeOf(error) === SERVICE_RECEIPT_REQUIRED_CODE
  );
}

/**
 * Was this create, sent with a `proof_path`, refused over that path?
 *
 * Any 400 but the receipt policy's. The form's own checks keep the other
 * fields inside what the API accepts, so a 400 to a create carrying proof is
 * the API turning the path down: minted under another chapter or for
 * another member, naming no object in the bucket, or already on another
 * member's entry. (A resend of
 * this member's own saved entry isn't refused: it answers with that entry.)
 * Retrying with the same path can never win, so the form drops it and the
 * next Send uploads the proof again. Read by status, not by the API's
 * sentences, which carry no code and may be reworded; at worst a 400 for
 * some other reason costs one extra upload.
 */
export function proofPathRefusedOf(error: unknown): boolean {
  return statusOf(error) === 400 && !receiptRequiredOf(error);
}
