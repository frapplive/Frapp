import { localClock, localIsoDate } from "@repo/formatting";
import {
  COMPOSER_CARD_WORDS,
  meetingDayLabel,
  meetingHasEnded,
  meetingPartLine,
  MEETING_TYPES,
  MEETING_TYPE_LABELS,
  MINUTES_READ_COPY,
  minutesEventPatch,
  type MeetingType,
} from "@repo/validation";

/**
 * The minutes' ⋯ in the new look (#7897 row 11): Edit details, Edit minutes, Mark who was there, Copy
 * link, Send in chat (posted minutes, #8187), Open event, Transcript, then
 * after a line Delete minutes. Web and
 * the phone draw these rows, in this order and these words, in two places:
 * the one-page minutes editor's header (`view: "editor"`) and the event
 * page's ⋯, where they fold in after the event's own rows (`view:
 * "event"`).
 */
export type MinutesMenuKey =
  | "details"
  | "edit"
  | "attendance"
  | "copyLink"
  | "sendInChat"
  | "openEvent"
  | "transcript"
  | "delete";

/** Where the menu is drawn. */
export type MinutesMenuView = "editor" | "event";

export const MINUTES_MENU_WORDS = {
  ...MINUTES_READ_COPY.menu,
  /**
   * On the event page the event's own Copy link sits in the same menu, so
   * the minutes' row says whose link it copies.
   */
  copyMinutesLink: "Copy minutes link",
  /** The same on the event page, beside the event's own Send in chat. */
  sendMinutesInChat: "Send minutes in chat",
  linkCopied: MINUTES_READ_COPY.linkCopied,
  copyFailed: "Couldn't copy the link. Copy it from the address bar.",
  deleteTitle: "Delete these minutes?",
  /** Ticked before Delete minutes answers: one slip never deletes them. */
  deleteAgree: "Delete them for everyone",
  deleteUnmet: "Check the box first",
  deleteCommit: "Delete minutes",
  deleted: "Minutes deleted",
  deleteFailed: "Couldn't delete the minutes.",
  restored: "Minutes are back",
  restoreFailed: "Couldn't bring the minutes back.",
} as const;

/** What the menu reads of the minutes. */
export interface MinutesMenuMeeting {
  status?: string | null;
  can_edit?: boolean | null;
  can_delete?: boolean | null;
  event_id?: string | null;
  transcript?: string | null;
  event_start_time: string;
  event_end_time?: string | null;
}

/**
 * The rows for this viewer, in order, by the API's gates: Edit details and
 * Edit minutes need `can_edit` (`PATCH /v1/meetings/:id`), Delete needs
 * `can_delete`, and Mark who was there is the events rule (`events:update`,
 * the same as the event's own attendance list) once the meeting is over.
 *
 * - In the editor the page is the editor, so Edit minutes is left out, and
 *   the Transcript waits until editing ends. A draft is written on its
 *   event's page, so Edit minutes is left out there too.
 * - On the event page the event is on screen and its own Take attendance
 *   stands under it, so Open event and Mark who was there are left out.
 * - Nothing changes while the minutes post.
 */
export function minutesMenuKeys(
  meeting: MinutesMenuMeeting,
  options: {
    view: MinutesMenuView;
    /** `events:update`: marks attendance and edits the event's facts. */
    canEditEvents: boolean;
    posting?: boolean;
    now?: number;
  },
): MinutesMenuKey[] {
  const { view, canEditEvents, posting = false, now = Date.now() } = options;
  const keys: MinutesMenuKey[] = [];
  const canEdit = !!meeting.can_edit && !posting;
  if (canEdit) keys.push("details");
  if (canEdit && view === "event" && meeting.status === "posted") {
    keys.push("edit");
  }
  if (
    view === "editor" &&
    !!meeting.event_id &&
    canEditEvents &&
    meetingHasEnded(meeting, now)
  ) {
    keys.push("attendance");
  }
  keys.push("copyLink");
  // Beside Copy link, as on every Frapp item (#8187): only posted minutes,
  // which are what a channel's card can name.
  if (meeting.status === "posted") keys.push("sendInChat");
  if (view === "editor" && meeting.event_id) keys.push("openEvent");
  if (view === "event" && !!meeting.transcript?.trim()) {
    keys.push("transcript");
  }
  if (meeting.can_delete) keys.push("delete");
  return keys;
}

/**
 * The row's words: the minutes' Copy link and Send in chat name themselves
 * beside the event's own.
 */
export function minutesMenuLabel(
  key: MinutesMenuKey,
  view: MinutesMenuView,
): string {
  switch (key) {
    case "details":
      return view === "event"
        ? MINUTES_MENU_WORDS.editType
        : MINUTES_MENU_WORDS.editDetails;
    case "edit":
      return MINUTES_MENU_WORDS.editMinutes;
    case "attendance":
      return MINUTES_MENU_WORDS.attendance;
    case "copyLink":
      return view === "event"
        ? MINUTES_MENU_WORDS.copyMinutesLink
        : MINUTES_MENU_WORDS.copyLink;
    case "sendInChat":
      return view === "event"
        ? MINUTES_MENU_WORDS.sendMinutesInChat
        : COMPOSER_CARD_WORDS.sendInChat;
    case "openEvent":
      return MINUTES_MENU_WORDS.openEvent;
    case "transcript":
      return MINUTES_MENU_WORDS.transcript;
    case "delete":
      return MINUTES_MENU_WORDS.delete;
  }
}

/**
 * Delete's question line: which minutes, as a chapter's share one name. A
 * draft with no meeting has no day: the one it holds is when it was begun.
 */
export function minutesDeleteLine(
  meeting: {
    event_name: string;
    event_start_time: string;
    event_id?: string | null;
    status?: string | null;
  },
  now?: Date,
): string {
  const begun = meeting.status === "draft" && !meeting.event_id;
  return meetingPartLine(
    meeting.event_name,
    begun ? null : meetingDayLabel(meeting.event_start_time, now),
  );
}

/**
 * Split rows into what goes before the menu's line and what after it
 * (Delete), so the event page can put the event's rows, then the minutes',
 * then a line, the event's Delete and the minutes' Delete.
 */
export function minutesMenuParts(keys: readonly MinutesMenuKey[]): {
  rows: MinutesMenuKey[];
  last: MinutesMenuKey[];
} {
  return {
    rows: keys.filter((key) => key !== "delete"),
    last: keys.filter((key) => key === "delete"),
  };
}

/**
 * The menu as both apps draw it, each row made by `entryFor`: the rows, then
 * the line and Delete minutes (`minutesMenuParts`). Drawn alone (the minutes
 * editor) through `eventMenuEntries([], …)`, or folded into the event's
 * menu, rows before its line and Delete after it.
 */
export function minutesMenuEntryParts<E>(
  meeting: MinutesMenuMeeting,
  options: {
    view: MinutesMenuView;
    canEditEvents: boolean;
    posting?: boolean;
  },
  entryFor: (key: MinutesMenuKey) => E,
): { rows: E[]; last: E[] } {
  const { rows, last } = minutesMenuParts(minutesMenuKeys(meeting, options));
  return { rows: rows.map(entryFor), last: last.map(entryFor) };
}

// ── Edit details ───────────────────────────────────────────────────────

/** The meeting's kind as the details form holds it. */
export interface MinutesTypeValue {
  meeting_type: MeetingType;
  other_label: string;
}

/** What the minutes store of their kind, as the form's value. */
function minutesTypeValueOf(meeting: {
  meeting_type: string;
  other_label?: string | null;
}): MinutesTypeValue {
  const known = (MEETING_TYPES as readonly string[]).includes(
    meeting.meeting_type,
  );
  return {
    meeting_type: (known ? meeting.meeting_type : "other") as MeetingType,
    other_label: meeting.other_label ?? "",
  };
}

/** Edit details' fields: the event's name and times, and the minutes' kind. */
export interface MinutesDetailsDraft {
  name: string;
  /** `YYYY-MM-DD`, the start's day on this device's clock. */
  day: string;
  /** `HH:MM`. */
  start: string;
  /** `HH:MM`, or empty for an event with no end. */
  end: string;
  /** Days the end sits after the start's day (a meeting past midnight). */
  endDays: number;
  type: MinutesTypeValue;
}

/** `YYYY-MM-DD` of a moment, on this device's clock. */
function localDayOf(iso: string): string {
  return localIsoDate(new Date(iso));
}

/** `HH:MM` of a moment, on this device's clock. */
function localClockOf(iso: string): string {
  return localClock(new Date(iso));
}

/** A day and clock on this device's clock, `days` later; null if malformed. */
export function localMoment(day: string, clock: string, days = 0): Date | null {
  const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  const t = /^(\d{1,2}):(\d{2})$/.exec(clock);
  if (!d || !t) return null;
  const at = new Date(2000, 0, 1, Number(t[1]), Number(t[2]));
  // The year, month and day at once (and after the constructor, which reads
  // years 0–99 as 19xx), so `days` past Dec 31 rolls into the next year.
  at.setFullYear(Number(d[1]), Number(d[2]) - 1, Number(d[3]) + days);
  return Number.isNaN(at.getTime()) ? null : at;
}

function daysBetween(fromDay: string, toDay: string): number {
  const from = localMoment(fromDay, "12:00");
  const to = localMoment(toDay, "12:00");
  if (!from || !to) return 0;
  return Math.round((to.getTime() - from.getTime()) / 86_400_000);
}

/** The form as the stored minutes open it. */
export function minutesDetailsDraftOf(meeting: {
  event_name: string;
  event_start_time: string;
  event_end_time?: string | null;
  meeting_type: string;
  other_label?: string | null;
}): MinutesDetailsDraft {
  const day = localDayOf(meeting.event_start_time);
  const end = meeting.event_end_time ?? null;
  return {
    name: meeting.event_name,
    day,
    start: localClockOf(meeting.event_start_time),
    end: end ? localClockOf(end) : "",
    endDays: end ? Math.max(0, daysBetween(day, localDayOf(end))) : 0,
    type: minutesTypeValueOf(meeting),
  };
}

/**
 * Move the start, keeping the meeting's length (today's sheets do: the end
 * follows a moved start).
 */
export function moveMinutesStart(
  draft: MinutesDetailsDraft,
  next: { day?: string; start?: string },
): MinutesDetailsDraft {
  const day = next.day ?? draft.day;
  const start = next.start ?? draft.start;
  const from = localMoment(draft.day, draft.start);
  const to = localMoment(day, start);
  const end = localMoment(draft.day, draft.end, draft.endDays);
  if (!from || !to || !end || !draft.end) return { ...draft, day, start };
  const moved = new Date(end.getTime() + (to.getTime() - from.getTime()));
  return {
    ...draft,
    day,
    start,
    end: localClockOf(moved.toISOString()),
    endDays: Math.max(0, daysBetween(day, localDayOf(moved.toISOString()))),
  };
}

/** Set the end's clock; an end at or before the start runs past midnight. */
export function setMinutesEnd(
  draft: MinutesDetailsDraft,
  end: string,
): MinutesDetailsDraft {
  const start = localMoment(draft.day, draft.start);
  const sameDay = localMoment(draft.day, end);
  if (!start || !sameDay) return { ...draft, end };
  return { ...draft, end, endDays: sameDay > start ? 0 : 1 };
}

export type MinutesDetailsProblem = "nameRequired" | "startRequired";

/**
 * What Save sends, by today's change rule (`minutes-details-dialog.tsx`):
 * the event's name and times only when the viewer may edit the event and
 * they changed (times only for a timed event, `timesShown`), and the
 * minutes' kind only when it changed (a trimmed `other_label`). A problem
 * holds Save.
 */
export function minutesDetailsSave(
  draft: MinutesDetailsDraft,
  stored: MinutesDetailsDraft,
  options: { canEditEvent: boolean; timesShown: boolean },
): {
  problem: MinutesDetailsProblem | null;
  eventPatch: { name?: string; start_time?: string; end_time?: string } | null;
  type: MinutesTypeValue | null;
} {
  const { canEditEvent, timesShown } = options;
  const typeChanged =
    draft.type.meeting_type !== stored.type.meeting_type ||
    (draft.type.meeting_type === "other" &&
      draft.type.other_label.trim() !== stored.type.other_label.trim());
  const type = typeChanged ? draft.type : null;
  if (!canEditEvent) return { problem: null, eventPatch: null, type };
  if (draft.name.trim().length === 0) {
    return { problem: "nameRequired", eventPatch: null, type };
  }
  const start = localMoment(draft.day, draft.start);
  if (timesShown && !start) {
    return { problem: "startRequired", eventPatch: null, type };
  }
  const storedStart = localMoment(stored.day, stored.start) ?? new Date(NaN);
  const storedEnd = stored.end
    ? localMoment(stored.day, stored.end, stored.endDays)
    : null;
  const end =
    timesShown && draft.end
      ? localMoment(draft.day, draft.end, draft.endDays)
      : storedEnd;
  const patch = minutesEventPatch(
    { name: draft.name, start: start ?? storedStart, end },
    { name: stored.name, start: storedStart, end: storedEnd },
    !timesShown,
  );
  return {
    problem: null,
    eventPatch: Object.keys(patch).length > 0 ? patch : null,
    type,
  };
}

/** The form's problem in words. */
export const MINUTES_DETAILS_PROBLEM_WORDS: Record<
  MinutesDetailsProblem,
  string
> = {
  nameRequired: MINUTES_READ_COPY.details.nameRequired,
  startRequired: MINUTES_READ_COPY.details.startRequired,
};

/** The minutes' rows drawn alone (the editor's ⋯): rows, a line, Delete. */
export function minutesMenuAlone<E>(parts: {
  rows: readonly E[];
  last: readonly E[];
}): (E | "separator")[] {
  return parts.last.length > 0
    ? [...parts.rows, "separator", ...parts.last]
    : [...parts.rows];
}

/** Edit details' kind choices, in today's order and words. */
export const MEETING_TYPE_OPTIONS = MEETING_TYPES.map((value) => ({
  value,
  label: MEETING_TYPE_LABELS[value],
}));
