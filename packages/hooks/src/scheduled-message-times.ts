/**
 * The times a scheduled chat message can be set for (#4956), shared by web
 * and the phone. Slack's "Schedule for later" offers the same shape: a couple
 * of presets on the member's own clock, then a custom date and time.
 *
 * All of it runs on the device's clock and zone: a chapter has no zone of its
 * own, and what the API stores is the instant.
 */

import {
  addIsoDays,
  formatWeekdayDay,
  localClock,
  localIsoDate,
} from "@repo/formatting";
import {
  midSentence,
  SCHEDULED_MESSAGE_MAX_AHEAD_DAYS,
} from "@repo/validation";
import { countOf } from "./google-drive-line";

/** What the presets send at: 9 AM, Slack's default. */
const SCHEDULE_PRESET_HOUR = 9;

/**
 * The days a scheduled message's date picker offers: today through the
 * furthest the API takes. The same for a new one and for an edit, so an
 * edit can't pick a day the server will refuse (sweep 12-14, finding 11).
 */
export function scheduleDayRange(now: Date): { first: string; last: string } {
  return pickedDayRange(now, SCHEDULED_MESSAGE_MAX_AHEAD_DAYS);
}

/** Today through this many days ahead, for the date picker of any "when". */
export function pickedDayRange(
  now: Date,
  days: number,
): { first: string; last: string } {
  const first = localIsoDate(now);
  return { first, last: addIsoDays(first, days) };
}

export interface SchedulePreset {
  key: "tomorrow" | "monday";
  label: string;
  at: Date;
}

function atHour(day: Date, hour: number): Date {
  const at = new Date(day);
  at.setHours(hour, 0, 0, 0);
  return at;
}

function addDays(day: Date, days: number): Date {
  const next = new Date(day);
  next.setDate(next.getDate() + days);
  return next;
}

const timeFormat = new Intl.DateTimeFormat(undefined, {
  hour: "numeric",
  minute: "2-digit",
});

/** "9:00 AM" in the device's locale. */
export function formatScheduleTime(at: Date): string {
  return timeFormat.format(at);
}

/**
 * Tomorrow at 9, and next Monday at 9 unless tomorrow is that Monday.
 */
export function schedulePresets(
  now: Date,
): [SchedulePreset, ...SchedulePreset[]] {
  const tomorrow = atHour(addDays(now, 1), SCHEDULE_PRESET_HOUR);
  // Days until the next Monday after today: 1 on a Sunday, 7 on a Monday.
  const toMonday = (8 - now.getDay()) % 7 || 7;
  const monday = atHour(addDays(now, toMonday), SCHEDULE_PRESET_HOUR);
  const time = formatScheduleTime(tomorrow);
  const presets: [SchedulePreset, ...SchedulePreset[]] = [
    { key: "tomorrow", label: `Tomorrow at ${time}`, at: tomorrow },
  ];
  if (monday.getTime() !== tomorrow.getTime()) {
    presets.push({ key: "monday", label: `Monday at ${time}`, at: monday });
  }
  return presets;
}

function sameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

/**
 * When a scheduled message goes, as a list row or a toast says it:
 * "Today at 8:00 AM", "Tomorrow at 9:00 AM", "Monday, November 16 at 9:00 AM", with
 * the year only when it isn't this one.
 */
export function formatScheduledFor(at: Date, now: Date): string {
  const time = formatScheduleTime(at);
  if (sameDay(at, now)) return `Today at ${time}`;
  if (sameDay(at, addDays(now, 1))) return `Tomorrow at ${time}`;
  return `${formatWeekdayDay(at, now) ?? ""} at ${time}`;
}

const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;

/** How far ahead a picked time may be. */
export interface PickedTimeLimits {
  /** The furthest, in days. */
  days: number;
  /** The soonest, in minutes, for a time that can't be the next moment. */
  minutes?: number;
}

/** What is wrong with a picked time. An empty day or time is an invalid date. */
function pickedTimeFault(
  at: Date,
  now: Date,
  { days, minutes = 0 }: PickedTimeLimits,
): "missing" | "past" | "soon" | "far" | null {
  // In milliseconds, as the API counts it, not calendar days: across a
  // daylight-saving change those differ by an hour.
  const ahead = at.getTime() - now.getTime();
  if (Number.isNaN(ahead)) return "missing";
  if (ahead <= 0) return "past";
  if (ahead < minutes * MINUTE_MS) return "soon";
  return ahead > days * DAY_MS ? "far" : null;
}

/**
 * Why a picked time can't be used, or null when it can, for any "when" with a
 * limit ahead: a scheduled message's, and a vote's closing time.
 */
export function pickedTimeProblem(
  at: Date,
  now: Date,
  limits: PickedTimeLimits,
): string | null {
  switch (pickedTimeFault(at, now, limits)) {
    case "missing":
      return "Pick a date and time.";
    case "past":
      return "Pick a time in the future.";
    case "soon":
      return `Pick a time at least ${limits.minutes} minutes away.`;
    case "far":
      return `Pick a time within ${limits.days} days.`;
    case null:
      return null;
  }
}

/**
 * The same, as the held button's hover word: what is wrong, named in a few
 * words, while the field's error keeps the sentence. `say` is for a "when"
 * that words its own: Remind me's.
 */
export function pickedTimeWord(
  at: Date,
  now: Date,
  limits: PickedTimeLimits,
  say: { missing?: string; far?: string } = {},
): string | null {
  switch (pickedTimeFault(at, now, limits)) {
    case "missing":
      return say.missing ?? "Date and time needed";
    case "past":
      return "Time already passed";
    case "soon":
      return `Under ${limits.minutes} minutes away`;
    case "far":
      return say.far ?? `Over ${limits.days} days away`;
    case null:
      return null;
  }
}

/** A scheduled message's own: the API refuses the past and past 120 days. */
const SCHEDULE_LIMITS: PickedTimeLimits = {
  days: SCHEDULED_MESSAGE_MAX_AHEAD_DAYS,
};

export function scheduleTimeProblem(at: Date, now: Date): string | null {
  return pickedTimeProblem(at, now, SCHEDULE_LIMITS);
}

export function scheduleTimeWord(at: Date, now: Date): string | null {
  return pickedTimeWord(at, now, SCHEDULE_LIMITS);
}

/** Why a scheduled message didn't post, for its row in the Scheduled list. */
export function scheduledFailureCopy(
  reason:
    "no_access" | "chapter_locked" | "not_sendable" | "send_failed" | null,
): string {
  switch (reason) {
    case "no_access":
      return "Not sent: you can no longer post here.";
    case "chapter_locked":
      return "Not sent: the chapter is read-only right now.";
    case "not_sendable":
      return "Not sent: this channel didn't take it.";
    default:
      return "Not sent.";
  }
}

type ScheduledExtras = {
  attachments: readonly { content_type: string }[];
  reply_to_id: string | null;
  thread_root_id: string | null;
};

/**
 * What a scheduled message carries besides its text (#4971), as its list row
 * says it: "Reply · 2 photos", "In a thread · 1 file". `null` for plain text.
 */
export function scheduledMessageExtras(row: ScheduledExtras): string | null {
  const parts: string[] = [];
  if (row.thread_root_id) parts.push("In a thread");
  else if (row.reply_to_id) parts.push("Reply");
  const photos = row.attachments.filter((file) =>
    file.content_type.startsWith("image/"),
  ).length;
  const files = row.attachments.length - photos;
  if (photos > 0) parts.push(countOf(photos, "photo"));
  if (files > 0) parts.push(countOf(files, "file"));
  return parts.length > 0 ? parts.join(" · ") : null;
}

/**
 * The words scheduling says (#4956, #5005): today's web composer's refusals
 * and toasts, and the new look's Send later on both apps (R15Messages),
 * which names the clock beside Send, its sheet, and its "Pick a day and
 * time" row as the board draws them.
 */
export const SCHEDULE_COPY = {
  offline: "Reconnect to schedule a message.",
  empty: "Type a message to schedule.",
  /** Save's hover word while the message is blank. */
  emptyWord: "Message needed",
  askFrapp: "Questions for Frapp can't be scheduled. Send them now.",
  command: "Commands can't be scheduled. Send them now.",
  uploading: "Wait for your files to finish uploading.",
  /** A staged photo whose upload failed (the phone's; web drops one). */
  photoFailed: "A photo didn't upload.",
  /** A second schedule while the first is still out: refused, not dropped. */
  busy: "Wait for the last message to finish scheduling.",
  failed: "Couldn't schedule it",
  notPutBack: (detail: string, where: string) =>
    `${detail} It couldn't be put back in the ${where}.`,
  /**
   * A schedule that failed after its composer was left (the conversation
   * or thread closed): why, and the words, which have nowhere to go back.
   */
  notScheduled: (detail: string, words: string) =>
    [`Your message wasn't scheduled. ${detail}`, words ? `“${words}”` : ""]
      .filter(Boolean)
      .join(" "),
  scheduled: (at: Date) =>
    `Scheduled for ${formatScheduledFor(at, new Date())}`,
  /** The clock beside Send, and the sheet it opens on the phone. */
  sendLater: "Send later",
  /** The custom time's title, as today's menu names it. */
  scheduleMessage: "Schedule message",
  inAnHour: "In an hour",
  pickDayAndTime: "Pick a day and time",
  date: "Date",
  time: "Time",
  schedule: "Schedule",
  cancel: "Cancel",
  /** Said when the typed date or time can't be read. */
  unreadable: "Try a date like Friday or November 14, and a time like 7pm.",
  list: "Scheduled messages",
  listNote: "Only you see these.",
  listEmpty: "Nothing scheduled here.",
  listFailed: "Couldn't load scheduled messages",
  moreFor: "More for this scheduled message",
  edit: "Edit",
  editTitle: "Edit scheduled message",
  sendNow: "Send now",
  delete: "Delete",
  /** Delete's confirm in the new look, whose destructive rows are confirmed. */
  deleteTitle: "Delete this scheduled message?",
  deleteLine: "It won't be posted.",
  /** The edit's text field. */
  message: "Message",
  save: "Save",
  sent: "Message sent",
  couldntSend: "Couldn't send it",
  couldntDelete: "Couldn't delete it",
  couldntSave: "Couldn't save it",
  /** Under a failed message's empty time while it is edited. */
  sendAtOnce: "Leave the time empty to send it as soon as you save.",
  notSent: (count: number) => `${count} not sent`,
} as const;

/** "In an hour" counts whole minutes from now. */
const HOUR_MS = 60 * MINUTE_MS;

export interface SendLaterPreset {
  key: "hour" | SchedulePreset["key"];
  label: string;
  at: Date;
}

/**
 * Send later's ready times in the new look (R15Messages: "three ready times,
 * then pick your own", after Slack): in an hour, then today's presets
 * (`schedulePresets`), so the two looks agree on tomorrow and Monday.
 */
export function sendLaterPresets(now: Date): SendLaterPreset[] {
  const hour = new Date(now.getTime() + HOUR_MS);
  hour.setSeconds(0, 0);
  return [
    { key: "hour", label: SCHEDULE_COPY.inAnHour, at: hour },
    ...schedulePresets(now),
  ];
}

/**
 * Why what the composer holds can't be scheduled, or `null` when it can
 * (#4956): no connection (scheduling is a write with no outbox), a photo
 * whose upload failed (said as today's phone says it), a file not yet up, a
 * slash command, a question for Frapp (#4713:
 * never posted, while it isn't known whether the member has Ask too), or
 * nothing to send.
 */
export function sendLaterRefusal(input: {
  text: string;
  files: number;
  uploading: boolean;
  failedUpload?: boolean;
  command: boolean;
  asksFrapp: boolean;
  offline: boolean;
}): string | null {
  if (input.offline) return SCHEDULE_COPY.offline;
  if (input.failedUpload) return SCHEDULE_COPY.photoFailed;
  if (input.uploading) return SCHEDULE_COPY.uploading;
  if (input.command) return SCHEDULE_COPY.command;
  if (input.asksFrapp) return SCHEDULE_COPY.askFrapp;
  if (input.text.trim().length === 0 && input.files === 0) {
    return SCHEDULE_COPY.empty;
  }
  return null;
}

/**
 * What the line above the composer says while the member has scheduled
 * messages in the conversation (or the thread): how many, and when the
 * soonest goes, so a message just scheduled confirms itself there. `null`
 * when there are none. The phone's today, and both apps' in the new look.
 */
export function scheduledLine(
  rows: readonly { status: "pending" | "failed"; send_at: string }[],
  now: Date,
): { label: string; failed: number } | null {
  if (rows.length === 0) return null;
  const count =
    rows.length === 1
      ? "1 scheduled message"
      : `${rows.length} scheduled messages`;
  const failed = rows.filter((row) => row.status === "failed").length;
  const soonest = rows
    .filter((row) => row.status !== "failed")
    .map((row) => new Date(row.send_at))
    .sort((a, b) => a.getTime() - b.getTime())[0];
  const label = soonest
    ? `${count} · next ${lowerFirst(formatScheduledFor(soonest, now))}`
    : count;
  return { label, failed };
}

/** "Tomorrow at 9:00 AM" reads "tomorrow at 9:00 AM" mid-sentence. */
function lowerFirst(text: string): string {
  return /^(Today|Tomorrow) /.test(text) ? midSentence(text) : text;
}

/**
 * The scheduled messages soonest first (#4956), a failed one, whose time
 * has passed, by the time it missed.
 */
export function scheduledSoonestFirst<T extends { send_at: string }>(
  rows: readonly T[],
): T[] {
  return [...rows].sort(
    (a, b) => new Date(a.send_at).getTime() - new Date(b.send_at).getTime(),
  );
}

/**
 * `YYYY-MM-DD` and `HH:MM` for a local instant, as a date field and a time
 * field hold them.
 */
export function scheduleParts(at: Date): { date: string; time: string } {
  return { date: localIsoDate(at), time: localClock(at) };
}

/**
 * The local instant a date field and a time field name; an invalid date
 * when either is empty, which `scheduleTimeProblem` reads as no time.
 */
export function scheduleAtParts(date: string, time: string): Date {
  if (!date || !time) return new Date(Number.NaN);
  const [y = Number.NaN, mo = Number.NaN, d = Number.NaN] = date
    .split("-")
    .map(Number);
  const [h = Number.NaN, mi = Number.NaN] = time.split(":").map(Number);
  return new Date(y, mo - 1, d, h, mi);
}
