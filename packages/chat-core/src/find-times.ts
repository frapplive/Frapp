import { formatDayTimeRange } from "@repo/formatting";
import {
  FIND_TIME_ANSWERS,
  FIND_TIME_NOTE_MAX_LENGTH,
  FIND_TIME_OPTIONS_MAX,
  FIND_TIME_OPTIONS_MIN,
  FIND_TIME_TITLE_MAX_LENGTH,
  findTimeResult,
  readFindTimeAnswers,
  readFindTimeEnding,
  tallyFindTimeAnswers,
  toastLine,
  type FindTimeAnswer,
  type FindTimeEnding,
  type FindTimeOptionTally,
} from "@repo/validation";
import { isCardClosed, isCardOrganizer } from "./card-closing";
import { canActOnMessage } from "./message-actions";
import { makePollOptionId, POLL_PICKS_PENDING_MS } from "./polls";
import {
  closesAtFor,
  POLL_CLOSE_CHOICES,
  type PollCloseChoice,
} from "./poll-draft";
import type { ChatMessage } from "./types";

/**
 * Find a time cards in chat (`kind: "find_time"`, #6335), shared by web's
 * renderer and form and the phone's, so both read, count and post a card the
 * same way. What the card draws from them is `./find-time-card`.
 *
 * The organizer proposes {@link FIND_TIME_OPTIONS_MIN} to
 * {@link FIND_TIME_OPTIONS_MAX} start times for one event of a set length, as
 * a Doodle or a Calendly meeting poll does; each member answers **Yes**, **If
 * needed** or **No** for each. A member's answers are their one
 * `chat_message_actions` row with `action_type: "availability"` and
 * `payload.answers`, a map from time to answer, changed in place as a vote is.
 * Names are shown per time: who's free is the point.
 *
 * The card closes as a poll does, at its end time or early by its organizer
 * or a `channels:manage` holder, and also once everyone has answered (#9181).
 * What follows was picked when it was posted (`on_end`): the server makes the
 * event at the time that won, or asks the organizer (`FindTimeEndingService`).
 * They can make it themselves at any time, open or closed: New event opens
 * filled in, and once the event is made the card links to it and closes
 * (`scheduleFindTime` in `./chat-client`). Times are stored in UTC and drawn
 * in each viewer's own time zone.
 */

export const FIND_TIME_ACTION_TYPE = "availability";

export {
  FIND_TIME_ANSWERS,
  FIND_TIME_NOTE_MAX_LENGTH,
  FIND_TIME_OPTIONS_MAX,
  FIND_TIME_OPTIONS_MIN,
  FIND_TIME_TITLE_MAX_LENGTH,
  type FindTimeAnswer,
};

/** Each answer's words on a button, and what the names line calls it. */
export const FIND_TIME_ANSWER_LABELS: Readonly<Record<FindTimeAnswer, string>> =
  {
    yes: "Yes",
    maybe: "If needed",
    no: "No",
  };

export interface FindTimeOption {
  id: string;
  /** When the event would start (ISO, UTC). */
  starts_at: string;
}

export interface FindTimePayload {
  title: string;
  /** Details under the title, if the organizer wrote any. */
  note?: string;
  /** How long the event would run. */
  duration_minutes: number;
  /** The proposed times, earliest first. */
  options: FindTimeOption[];
  /** When answers end on their own (ISO), or absent. */
  closes_at?: string;
  /** What happens once answers are in, or absent on a card from before #9181. */
  on_end?: FindTimeEnding;
  /** Set by the server when it closes early, is scheduled or everyone answered. */
  closed_at?: string;
  closed_by?: string | null;
  /** Set by the server once it has done what `on_end` asks. */
  ended_at?: string;
  /** Set by the server once a time is scheduled as an event. */
  scheduled_option_id?: string;
  event_id?: string;
}

/** The card in a message, or `null` when it can't be drawn. */
export function readFindTimePayload(
  message: Pick<ChatMessage, "payload">,
): FindTimePayload | null {
  const raw = message.payload;
  if (!raw || typeof raw !== "object") return null;
  const card = raw as Record<string, unknown>;
  if (typeof card.title !== "string" || !Array.isArray(card.options)) {
    return null;
  }
  const options: FindTimeOption[] = [];
  for (const option of card.options) {
    if (!option || typeof option !== "object") continue;
    const { id, starts_at } = option as Record<string, unknown>;
    if (typeof id !== "string" || typeof starts_at !== "string") continue;
    if (Number.isNaN(Date.parse(starts_at))) continue;
    options.push({ id, starts_at });
  }
  if (options.length === 0) return null;
  const duration =
    typeof card.duration_minutes === "number" && card.duration_minutes > 0
      ? card.duration_minutes
      : 60;
  const text = (key: string): string | undefined =>
    typeof card[key] === "string" && (card[key] as string) !== ""
      ? (card[key] as string)
      : undefined;
  const note = text("note");
  const closesAt = text("closes_at");
  const closedAt = text("closed_at");
  const scheduledOption = text("scheduled_option_id");
  const eventId = text("event_id");
  const onEnd = readFindTimeEnding(card.on_end);
  const endedAt = text("ended_at");
  return {
    title: card.title,
    ...(note && note.trim() !== "" ? { note } : {}),
    duration_minutes: duration,
    options,
    ...(closesAt ? { closes_at: closesAt } : {}),
    ...(onEnd ? { on_end: onEnd } : {}),
    ...(endedAt ? { ended_at: endedAt } : {}),
    ...(closedAt
      ? {
          closed_at: closedAt,
          closed_by: typeof card.closed_by === "string" ? card.closed_by : null,
        }
      : {}),
    ...(scheduledOption && eventId
      ? { scheduled_option_id: scheduledOption, event_id: eventId }
      : {}),
  };
}

// ── Making one ──────────────────────────────────────────────────────────

/** What a form asks for: the times as instants, in the organizer's zone. */
export interface FindTimeMessageInput {
  title: string;
  note?: string;
  durationMinutes: number;
  /** Each proposed start (ISO). */
  startsAt: readonly string[];
  /** When answers end (ISO), or `null` for no end time. */
  closesAt: string | null;
  /** What happens once answers are in. */
  onEnd: FindTimeEnding;
}

/**
 * The message a form posts: `content` is the title, so a client from before
 * this card draws it as text; `payload` is the card, times sorted earliest
 * first, each with a fresh id. The server checks and rebuilds it
 * (`normalizeFindTimeCard`).
 */
export function buildFindTimeMessage(input: FindTimeMessageInput): {
  content: string;
  payload: FindTimePayload;
} {
  const title = input.title.trim();
  const note = input.note?.trim();
  const options = [...input.startsAt]
    .sort((a, b) => Date.parse(a) - Date.parse(b))
    .map((starts_at) => ({ id: makePollOptionId(), starts_at }));
  return {
    content: title,
    payload: {
      title,
      ...(note ? { note } : {}),
      duration_minutes: input.durationMinutes,
      options,
      ...(input.closesAt ? { closes_at: input.closesAt } : {}),
      on_end: input.onEnd,
    },
  };
}

/** The lengths a form offers, in minutes, an hour first. */
export const FIND_TIME_DURATION_CHOICES: readonly {
  minutes: number;
  label: string;
}[] = [
  { minutes: 30, label: "30 min" },
  { minutes: 60, label: "1 hour" },
  { minutes: 90, label: "1.5 hours" },
  { minutes: 120, label: "2 hours" },
  { minutes: 180, label: "3 hours" },
];
export const DEFAULT_FIND_TIME_DURATION = 60;

/**
 * When answers close: the poll's choices (`POLL_CLOSE_CHOICES`) less an hour,
 * which is too short for a whole chapter to answer, with three days the
 * default, a week ahead being the usual planning horizon.
 */
export type FindTimeCloseChoice = Exclude<PollCloseChoice, "1h">;
export const FIND_TIME_CLOSE_CHOICES = POLL_CLOSE_CHOICES.filter(
  (
    choice,
  ): choice is (typeof POLL_CLOSE_CHOICES)[number] & {
    id: FindTimeCloseChoice;
  } => choice.id !== "1h",
);
export const DEFAULT_FIND_TIME_CLOSE: FindTimeCloseChoice = "3d";

/** The deadline a close choice sets, from `now` (ISO), or `null` for none. */
export function findTimeClosesAt(
  choice: FindTimeCloseChoice,
  now: number,
): string | null {
  return closesAtFor(choice, new Date(now))?.toISOString() ?? null;
}

/**
 * Where a new time starts in a form: the evening after the last time the
 * draft holds, so adding a few walks through the week. The first is 7 PM the
 * day after answers close ({@link DEFAULT_FIND_TIME_CLOSE}), so the event is
 * still ahead when they are in. Local to the organizer.
 */
export function nextFindTimeStart(
  startsAt: readonly string[],
  now: number,
): Date {
  const latest = startsAt
    .map((value) => Date.parse(value))
    .filter((at) => !Number.isNaN(at))
    .sort((a, b) => b - a)[0];
  const next = new Date(
    latest ?? findTimeClosesAt(DEFAULT_FIND_TIME_CLOSE, now) ?? now,
  );
  next.setDate(next.getDate() + 1);
  if (latest === undefined) next.setHours(19, 0, 0, 0);
  return next;
}

/** A draft as a form holds it, for {@link findTimeDraftErrors}. */
export interface FindTimeDraft {
  title: string;
  note?: string;
  /** Each proposed start (ISO), or `null` for a row whose date or time is unreadable. */
  startsAt: readonly (string | null)[];
}

/**
 * What's wrong with a draft, one message per field a form shows it under, or
 * an empty object when it can post. `times` is keyed by the row's index.
 */
export function findTimeDraftErrors(
  draft: FindTimeDraft,
  now: number,
): {
  title?: string;
  note?: string;
  times?: string;
  time?: Record<number, string>;
} {
  const errors: ReturnType<typeof findTimeDraftErrors> = {};
  const title = draft.title.trim();
  if (!title) errors.title = "Add a title.";
  else if (title.length > FIND_TIME_TITLE_MAX_LENGTH) {
    errors.title = `Keep the title under ${FIND_TIME_TITLE_MAX_LENGTH} characters.`;
  }
  if ((draft.note?.trim().length ?? 0) > FIND_TIME_NOTE_MAX_LENGTH) {
    errors.note = `Keep the details under ${FIND_TIME_NOTE_MAX_LENGTH} characters.`;
  }
  const time: Record<number, string> = {};
  const seen = new Map<number, number>();
  draft.startsAt.forEach((value, index) => {
    if (value === null) {
      time[index] = "Pick a date and time.";
      return;
    }
    const at = Date.parse(value);
    if (Number.isNaN(at)) {
      time[index] = "Pick a date and time.";
    } else if (at <= now) {
      time[index] = "Pick a time that hasn't passed.";
    } else if (seen.has(at)) {
      time[index] = "This time is already listed.";
    } else {
      seen.set(at, index);
    }
  });
  if (Object.keys(time).length > 0) errors.time = time;
  if (draft.startsAt.length < FIND_TIME_OPTIONS_MIN) {
    errors.times = `Propose at least ${FIND_TIME_OPTIONS_MIN} times.`;
  } else if (draft.startsAt.length > FIND_TIME_OPTIONS_MAX) {
    errors.times = `Propose at most ${FIND_TIME_OPTIONS_MAX} times.`;
  }
  return errors;
}

// ── Reading one ─────────────────────────────────────────────────────────

/** When an option ends, from its start and the card's length. */
function findTimeOptionEnd(
  option: FindTimeOption,
  payload: Pick<FindTimePayload, "duration_minutes">,
): string {
  return new Date(
    Date.parse(option.starts_at) + payload.duration_minutes * 60_000,
  ).toISOString();
}

/**
 * An option as a row names it, in the viewer's own time zone: "Thursday,
 * December 4 · 7:00 – 8:00 PM".
 */
export function findTimeOptionLabel(
  option: FindTimeOption,
  payload: Pick<FindTimePayload, "duration_minutes">,
  now: number,
): string {
  return (
    formatDayTimeRange(
      option.starts_at,
      findTimeOptionEnd(option, payload),
      new Date(now),
    ) ?? option.starts_at
  );
}

export interface FindTimeTally {
  /** Each option's members by answer, in the order they first answered. */
  byOption: Record<string, FindTimeOptionTally>;
  /** Members who answered at least one time. */
  answered: string[];
  /** The viewer's answers, by option id. */
  mine: Record<string, FindTimeAnswer>;
}

/**
 * Who answered what, from the raw `chat_message_actions` rows on the
 * message (one `availability` row per member).
 */
export function tallyFindTime(
  message: Pick<ChatMessage, "actions">,
  payload: FindTimePayload,
  viewerId: string | null,
): FindTimeTally {
  const optionIds = payload.options.map((option) => option.id);
  const rows = message.actions.filter(
    (action) => action.action_type === FIND_TIME_ACTION_TYPE,
  );
  const mine = viewerId && rows.find((row) => row.user_id === viewerId);
  return {
    ...tallyFindTimeAnswers(optionIds, rows),
    mine: mine ? readFindTimeAnswers(mine.payload, optionIds) : {},
  };
}

/** The time that was scheduled, or `null`. */
export function scheduledFindTimeOption(
  payload: FindTimePayload,
): FindTimeOption | null {
  if (!payload.scheduled_option_id || !payload.event_id) return null;
  return (
    payload.options.find((o) => o.id === payload.scheduled_option_id) ?? null
  );
}

// ── Answering ───────────────────────────────────────────────────────────

/** The viewer's last tap, while the card hasn't caught up with it. */
export interface PendingFindTimeAnswers {
  answers: Record<string, FindTimeAnswer>;
  /** `Date.now()` at the tap. */
  at: number;
}

/**
 * The answers a tap sends from a card: the viewer's map with `answer` set for
 * `optionId`, or cleared when the card draws it as theirs already (a second
 * tap takes it back). The whole map goes every time; an empty one clears
 * every answer and the API keeps the row, as an emptied vote does.
 *
 * It is built on the member's last tap while that is fresh, as a multi-choice
 * vote is (`castPollVote`): an answer isn't optimistic, so a second tap
 * before the first comes back would otherwise drop the first. Whether a tap
 * gives or takes back is read from what the card draws, so tapping again on
 * an answer that hasn't shown yet, or that failed, gives it once more. One
 * drawn while the last tap asked for another is gone back to, not cleared.
 */
export function castAvailability(
  tally: FindTimeTally,
  pending: { current: PendingFindTimeAnswers | null },
  optionId: string,
  answer: FindTimeAnswer,
  now: number = Date.now(),
): { answers: Record<string, FindTimeAnswer> } {
  const answers = {
    ...(pending.current && now - pending.current.at < POLL_PICKS_PENDING_MS
      ? pending.current.answers
      : tally.mine),
  };
  const last = answers[optionId];
  const drawn = tally.mine[optionId] === answer;
  if (drawn && (last === undefined || last === answer)) {
    delete answers[optionId];
  } else answers[optionId] = answer;
  pending.current = { answers, at: now };
  return { answers };
}

/** Whether the card takes answers: open, on the server, and not deleted. */
export function canAnswerFindTime(
  message: Pick<ChatMessage, "_status" | "is_deleted">,
  payload: FindTimePayload,
  now: number,
): boolean {
  return canActOnMessage(message) && !isCardClosed(payload, now);
}

/**
 * Whether closing the card now makes its event at once: it is set to, and
 * one time has won (`findTimeResult`, which the server decides by).
 */
export function closingMakesEvent(message: ChatMessage, now: number): boolean {
  const payload = readFindTimePayload(message);
  if (payload?.on_end !== "make") return false;
  const { byOption } = tallyFindTime(message, payload, null);
  return findTimeResult(payload.options, byOption, now).verdict === "won";
}

// ── Scheduling ──────────────────────────────────────────────────────────

export const CLOSE_FIND_TIME_CONFIRM_TITLE = "Close Find a time?";
export const CLOSE_FIND_TIME_CONFIRM_BODY = "It can't be reopened.";
export const CLOSE_FIND_TIME_MAKES_EVENT_BODY =
  "It makes the event now, and can't be reopened.";
export const CLOSE_FIND_TIME_CONFIRM_LABEL = "Close";
/**
 * Close's row in a message's menu (#7590): the card's name goes with it
 * there, since the menu has no card around it, as Close poll and Close
 * sign-ups carry theirs. The question it asks is the card's own.
 */
export const CLOSE_FIND_TIME_MENU_LABEL = "Close Find a time";

/** What the card's Make the event says when it can't open New event. */
export const MAKE_FIND_TIME_EVENT_FAILED = "Couldn't open New event";

/** What a failed link says, after the event was made: today's words. */
export const FIND_TIME_LINK_FAILED_TITLE = "Couldn't link the event";
export function findTimeNotLinkedLine(name: string): string {
  return `${name} is on the calendar, but Find a time couldn't link to it.`;
}
/** The toast for an event made whose id was lost: it stands unlinked. */
export function findTimeNotLinkedToast(name: string): string {
  return toastLine(FIND_TIME_LINK_FAILED_TITLE, findTimeNotLinkedLine(name));
}

/**
 * Whether the viewer may make the event at any of the card's times: they
 * organize it (its creator, or a `channels:manage` holder,
 * `isCardOrganizer`), their role can make events, and no time has been
 * scheduled yet. Open or closed.
 */
export function canScheduleFindTime(
  message: Pick<ChatMessage, "sender_id" | "_status" | "is_deleted">,
  payload: FindTimePayload,
  viewerId: string | null,
  canManageChannels: boolean,
  canCreateEvents: boolean,
): boolean {
  return (
    canCreateEvents &&
    !scheduledFindTimeOption(payload) &&
    isCardOrganizer(message, viewerId, canManageChannels)
  );
}

/**
 * What New event opens with when the organizer picks `option`: the
 * card's title and details, and the time as a start and end instant.
 */
export function findTimeEventDraft(
  payload: FindTimePayload,
  option: FindTimeOption,
): { name: string; description: string; startsAt: string; endsAt: string } {
  return {
    name: payload.title,
    description: payload.note ?? "",
    startsAt: new Date(option.starts_at).toISOString(),
    endsAt: findTimeOptionEnd(option, payload),
  };
}
