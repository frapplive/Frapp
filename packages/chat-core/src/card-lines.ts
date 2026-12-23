import {
  formatEndsLabel,
  formatEventWhen,
  formatPoints,
} from "@repo/formatting";
import {
  readAskPostedAnswer,
  type AskPostedAnswer,
  CHAT_CARD_WORDS,
  DEFAULT_POINT_WORDS,
  EVENT_PAGE_COPY,
  EVENT_TENTATIVE_LABEL,
  eventTakesAttendance,
  isEventTiming,
  readMinutesCardPayload,
  readRushSignupsCardPayload,
  recordOfMentionHref,
  type MinutesCardPayload,
  type PointWords,
  type RushSignupsCardPayload,
  type TaskProofKind,
} from "@repo/validation";
import { isCardClosed } from "./card-closing";
import {
  readAnnouncementBody,
  readEventPayload,
  readHoursPayload,
  readPointsPayload,
  readRushPayload,
  readTaskPayload,
} from "./cards";
import { readFindTimePayload, type FindTimePayload } from "./find-times";
import { readFormPayload, type FormPayload } from "./forms";
import type {
  EventPayload,
  HoursPayload,
  PointsPayload,
  RushPayload,
  TaskPayload,
} from "./integrations/payloads";
import { readRolePickerPayload, type RolePickerPayload } from "./role-pickers";
import { readSignupPayload, type SignupPayload } from "./signups";
import {
  isMultiChoicePoll,
  pollChoiceHint,
  readPollPayload,
  type PollPayload,
  type PollTally,
} from "./polls";
import type { ChatMessage } from "./types";

/**
 * The lines of the new look's event, poll, task and minutes cards (R6Cards,
 * R15Meetings), worded
 * once for web and the phone: a type line, a title, and one line of facts
 * joined by a middle dot. The words are `CHAT_CARD_WORDS` in
 * `@repo/validation`.
 */

/** A message the new look draws as a card, with the card it reads. */
export type DrawnCard =
  | { kind: "event"; payload: EventPayload }
  | { kind: "poll"; payload: PollPayload }
  | { kind: "task"; payload: TaskPayload }
  /**
   * Posted minutes sent to a channel (#7285, board R15Meetings): a link with
   * the meeting's name and day, never the minutes' words.
   */
  | { kind: "minutes"; payload: MinutesCardPayload }
  /** The kinds today's chat draws as cards, drawn in the new look too (#7590). */
  | { kind: "signup"; payload: SignupPayload }
  | { kind: "find_time"; payload: FindTimePayload }
  | { kind: "form"; payload: FormPayload }
  | { kind: "ask_answer"; payload: AskPostedAnswer }
  | { kind: "points"; payload: PointsPayload }
  | { kind: "hours"; payload: HoursPayload }
  | { kind: "role_picker"; payload: RolePickerPayload }
  | { kind: "rush"; payload: RushPayload }
  /** The day's sign-ups (#5985): a day, filled from each reader's own read. */
  | { kind: "rush_signups"; payload: RushSignupsCardPayload }
  /** An announcement's body, the words it posts (`readAnnouncementBody`). */
  | { kind: "announcement"; payload: { body: string } }
  /** A document sent with Send in chat (#8187, {@link readSharedRecord}). */
  | { kind: "document"; payload: SharedRecordPayload }
  /**
   * An event that leaves anyone out, sent to a conversation (#8279,
   * {@link readSharedRecord}): each reader draws it from their own read, so
   * one it doesn't invite sees "Private event" and never its details.
   */
  | { kind: "shared_event"; payload: SharedRecordPayload };

/**
 * The card a message draws, or `null` for every other message: a plain one,
 * a kind no card draws (dues, loading, the audit log's own line), a deleted
 * one (its payload is gone), and one whose payload doesn't read, which keeps
 * its one line instead.
 */
export function readDrawnCard(message: ChatMessage): DrawnCard | null {
  if (message.is_deleted) return null;
  if (message.kind === "event") {
    const payload = readEventPayload(message);
    return payload ? { kind: "event", payload } : null;
  }
  if (message.kind === "poll") {
    const payload = readPollPayload(message);
    return payload ? { kind: "poll", payload } : null;
  }
  if (message.kind === "task") {
    const payload = readTaskPayload(message);
    return payload ? { kind: "task", payload } : null;
  }
  if (message.kind === "minutes") {
    const payload = readMinutesCardPayload(message.payload);
    return payload ? { kind: "minutes", payload } : null;
  }
  const shared = readSharedRecord(message);
  if (shared) {
    return shared.kind === "document"
      ? { kind: "document", payload: shared.payload }
      : { kind: "shared_event", payload: shared.payload };
  }
  return readOtherCard(message);
}

/** A record sent with Send in chat: which one, and the note under it. */
export interface SharedRecordPayload {
  record_id: string;
  /** The words the sender typed with it, or `null`. */
  note: string | null;
}

/**
 * A document (#8187) or an event that leaves anyone out (#8279) sent to a
 * conversation: the server writes a plain message whose first line is the
 * record's token alone and whose other lines are the note
 * (`ChatCardService.sendRecordMention`), so the row carries no name, day or
 * place. Such a message draws as the record's card, which each reader names
 * for themselves: a reader who can't open it never learns its name. Any other
 * message, a token in running words among them, keeps its words and the
 * token's pill. A task's token stays a pill: tasks have no shared card.
 */
export function readSharedRecord(
  message: Pick<ChatMessage, "kind" | "content" | "is_deleted">,
): { kind: "document" | "event"; payload: SharedRecordPayload } | null {
  if (message.is_deleted || (message.kind ?? "text") !== "text") return null;
  const content = message.content ?? "";
  const lineEnd = content.indexOf("\n");
  const first = lineEnd === -1 ? content : content.slice(0, lineEnd);
  const target = recordOfMentionHref(first);
  if (target?.kind !== "document" && target?.kind !== "event") return null;
  const note = lineEnd === -1 ? "" : content.slice(lineEnd + 1);
  return {
    kind: target.kind,
    payload: { record_id: target.id, note: note.trim() ? note : null },
  };
}

/** The cards #7590 brought over from today's chat, by kind. */
function readOtherCard(message: ChatMessage): DrawnCard | null {
  switch (message.kind) {
    case "signup": {
      const payload = readSignupPayload(message);
      return payload ? { kind: "signup", payload } : null;
    }
    case "find_time": {
      const payload = readFindTimePayload(message);
      return payload ? { kind: "find_time", payload } : null;
    }
    case "form": {
      const payload = readFormPayload(message);
      return payload ? { kind: "form", payload } : null;
    }
    case "ask_answer": {
      const payload = readAskPostedAnswer(message.payload);
      return payload ? { kind: "ask_answer", payload } : null;
    }
    case "points": {
      const payload = readPointsPayload(message);
      return payload ? { kind: "points", payload } : null;
    }
    case "hours": {
      const payload = readHoursPayload(message);
      return payload ? { kind: "hours", payload } : null;
    }
    case "role_picker": {
      const payload = readRolePickerPayload(message);
      return payload ? { kind: "role_picker", payload } : null;
    }
    case "rush": {
      const payload = readRushPayload(message);
      return payload ? { kind: "rush", payload } : null;
    }
    case "rush_signups": {
      const payload = readRushSignupsCardPayload(message.payload);
      return payload ? { kind: "rush_signups", payload } : null;
    }
    case "announcement": {
      const body = readAnnouncementBody(message);
      return body ? { kind: "announcement", payload: { body } } : null;
    }
    default:
      return null;
  }
}

/**
 * The note a minutes card's sender typed, drawn above the card, or `null`
 * when they typed none: the message's `content` is then the server's one
 * line for builds that can't draw the card (`minutesCardFallback`), which
 * the card already says. {@link cardNote} for every card that carries one.
 */
export function minutesCardNote(
  message: Pick<ChatMessage, "content">,
  card: Pick<MinutesCardPayload, "content_is_label">,
): string | null {
  if (card.content_is_label) return null;
  return message.content.trim() ? message.content : null;
}

/** The cards a member can send with a note of their own (#8187). */
const NOTED_CARD_KINDS = new Set(["poll", "task", "event", "minutes"]);

/**
 * The note the sender typed above a poll, task, event or minutes card
 * (#8187), drawn above the card, or `null` when there is none to draw.
 *
 * A card sent with a note says `content_is_label: false` and its `content`
 * is the note. With no note it says `content_is_label: true`, and `content`
 * is only the card's own line for builds that can't draw it. A card built
 * before notes says neither: minutes always said, but an older poll's
 * `content` is its question (`buildPollMessage`) and an older task or event
 * card's is the server's line ("Assigned …", "… scheduled …"), so for those
 * three only an explicit `false` is a note. Any other kind has no note.
 */
export function cardNote(
  message: Pick<ChatMessage, "content" | "kind" | "payload">,
): string | null {
  if (!NOTED_CARD_KINDS.has(message.kind)) return null;
  const payload = message.payload as
    { content_is_label?: unknown } | null | undefined;
  const isLabel = payload?.content_is_label;
  if (isLabel === true) return null;
  if (message.kind !== "minutes" && isLabel !== false) return null;
  return message.content.trim() ? message.content : null;
}

/** Facts on one line, joined by a middle dot; an empty one is left out. */
export function cardFacts(
  ...facts: readonly (string | null | undefined | false)[]
): string {
  return facts.filter((fact): fact is string => !!fact).join(" · ");
}

/**
 * "Event · Brotherhood", or "Event" for an event with no type, then
 * "Tentative" for an event not yet firm and "Required" for one that requires
 * the viewer, as today's card badges them (#6098, #4132).
 */
export function eventCardType(
  typeName: string | null | undefined,
  marks: { tentative?: boolean; required?: boolean } = {},
): string {
  const name = typeName?.trim();
  return [
    CHAT_CARD_WORDS.event,
    name || null,
    marks.tentative ? EVENT_TENTATIVE_LABEL : null,
    marks.required ? EVENT_PAGE_COPY.required : null,
  ]
    .filter((part): part is string => part !== null)
    .reduce((line, part) => CHAT_CARD_WORDS.typed(line, part));
}

/** The fields of an event as `GET /v1/events/{id}` serves them, loosely. */
export type LiveEventFields = {
  name?: unknown;
  start_time?: unknown;
  end_time?: unknown;
  location?: unknown;
  point_value?: unknown;
  timing?: unknown;
  start_date?: unknown;
  end_date?: unknown;
  calendar_only?: unknown;
  is_tentative?: unknown;
};

/** A day field as the event carries it: a string, or `null` for none. */
function isDayField(value: unknown): value is string | null {
  return value === null || typeof value === "string";
}

/**
 * The card's event: the snapshot it was posted with, brought up to date by
 * the event as it is now where that has been read, so an edit to the name,
 * the time, the place or the points shows on the card too. Its shape comes
 * along (timing, its days, calendar-only): a posted card is always of a timed
 * event, so an event edited since to all day or time TBD is drawn by its days
 * rather than its stored midnights, and one that no longer takes attendance
 * drops its points.
 */
export function liveEventCard(
  payload: EventPayload,
  live: LiveEventFields | null | undefined,
): EventPayload {
  if (!live) return payload;
  return {
    ...payload,
    ...(typeof live.name === "string" ? { name: live.name } : {}),
    ...(typeof live.start_time === "string"
      ? { start_time: live.start_time }
      : {}),
    ...(typeof live.end_time === "string" ? { end_time: live.end_time } : {}),
    ...(live.location === null || typeof live.location === "string"
      ? { location: live.location?.trim() ? live.location : null }
      : {}),
    ...(typeof live.point_value === "number" &&
    Number.isFinite(live.point_value)
      ? { point_value: live.point_value }
      : {}),
    ...(isEventTiming(live.timing) ? { timing: live.timing } : {}),
    ...(isDayField(live.start_date) ? { start_date: live.start_date } : {}),
    ...(isDayField(live.end_date) ? { end_date: live.end_date } : {}),
    ...(typeof live.calendar_only === "boolean"
      ? { calendar_only: live.calendar_only }
      : {}),
    ...(typeof live.is_tentative === "boolean"
      ? { is_tentative: live.is_tentative }
      : {}),
  };
}

/**
 * "Friday · 8:00 – 10:00 PM · Chapter house · 5 points": when
 * (`formatEventWhen`), where, and the points for being there, on an event
 * that takes attendance.
 */
export function eventCardFacts(
  event: EventPayload,
  now: Date,
  /** The chapter's word for points (#7551). */
  words: PointWords = DEFAULT_POINT_WORDS,
): string {
  return cardFacts(
    formatEventWhen(event, now),
    event.location,
    event.point_value > 0 &&
      eventTakesAttendance(event) &&
      formatPoints(event.point_value, words),
  );
}

/**
 * A poll's type line: "Poll · Pick any" for an open one that takes more
 * than one pick, else "Poll" (#8070). Its options' marks say the same by
 * shape. A closed one asks nobody to pick: its facts line says what it
 * allowed instead (`pollCardFacts`).
 */
export function pollCardType(payload: PollPayload, now: number): string {
  return isMultiChoicePoll(payload) && !isCardClosed(payload, now)
    ? CHAT_CARD_WORDS.typed(CHAT_CARD_WORDS.poll, CHAT_CARD_WORDS.pickAny)
    : CHAT_CARD_WORDS.poll;
}

/**
 * The line under a poll's options: "24 of 47 voted · Closes Monday at 9:00
 * PM". A poll with no deadline says so, and a closed one says Closed. An
 * open poll's Pick any is said by the type line (`pollCardType`), not here
 * (#8070); a closed multi-choice poll leads with "More than one choice was
 * allowed" (`pollChoiceHint`), as today's card says. `members` is
 * how many can read the conversation, or `null` while that is unknown; a
 * count lower than the voters (members who left) isn't drawn.
 */
export function pollCardFacts(
  payload: PollPayload,
  tally: PollTally,
  members: number | null,
  now: number,
): string {
  const closed = isCardClosed(payload, now);
  const voted =
    tally.voters === 0
      ? CHAT_CARD_WORDS.noVotes
      : CHAT_CARD_WORDS.voted(
          tally.voters,
          members !== null && members >= tally.voters ? members : null,
        );
  const closing = closed
    ? CHAT_CARD_WORDS.closed
    : payload.closes_at
      ? formatEndsLabel("Closes", payload.closes_at, new Date(now))
      : CHAT_CARD_WORDS.noEndDate;
  return cardFacts(closed && pollChoiceHint(payload, true), voted, closing);
}

/**
 * "Due Saturday · 2 of 5 subtasks · A photo when done · 5 points": the due
 * line as the task's status words it (`taskDueLine` in `@repo/hooks`), how
 * far through its subtasks, what marking it done asks for, and its points.
 */
export function taskCardFacts(input: {
  due: string | null | undefined;
  /** How far through its subtasks: "2 of 5", or `null` for none. */
  subtasks?: string | null;
  proofKind: TaskProofKind | null | undefined;
  points: number;
  /** The chapter's word for points (#7551). */
  words?: PointWords;
}): string {
  const proof =
    input.proofKind === "photo" || input.proofKind === "link"
      ? CHAT_CARD_WORDS.proof[input.proofKind]
      : null;
  return cardFacts(
    input.due,
    input.subtasks ? CHAT_CARD_WORDS.subtasks(input.subtasks) : null,
    proof,
    input.points > 0 && formatPoints(input.points, input.words),
  );
}
