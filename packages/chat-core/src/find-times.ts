import {
  formatClockShort,
  formatDayTimeRange,
  formatWeekdayDay,
  formatEndsLabel,
} from "@repo/formatting";
import {
  FIND_TIME_ANSWERS,
  FIND_TIME_DURATION_MAX_MINUTES,
  FIND_TIME_DURATION_MIN_MINUTES,
  FIND_TIME_NOTE_MAX_LENGTH,
  FIND_TIME_OPTIONS_MAX,
  FIND_TIME_OPTIONS_MIN,
  FIND_TIME_TITLE_MAX_LENGTH,
  toastLine,
  type FindTimeAnswer,
} from "@repo/validation";
import { isCardClosed, isCardOrganizer } from "./card-closing";
import { canActOnMessage } from "./message-actions";
import { makePollOptionId, POLL_PICKS_PENDING_MS } from "./polls";
import {
  closesAtFor,
  POLL_CLOSE_CHOICES,
  type PollCloseChoice,
} from "./poll-draft";
import { signupHoldersLine } from "./signups";
import type { ChatMessage } from "./types";

/**
 * Find a time cards in chat (`kind: "find_time"`, #6335), shared by web's
 * renderer and form and the phone's card and sheet, so both read, count and
 * post a card the same way.
 *
 * The organizer proposes {@link FIND_TIME_OPTIONS_MIN} to
 * {@link FIND_TIME_OPTIONS_MAX} start times for one event of a set length, as
 * a Doodle or a Calendly meeting poll does; each member answers **Yes**, **If
 * needed** or **No** for each. A member's answers are their one
 * `chat_message_actions` row with `action_type: "availability"` and
 * `payload.answers`, a map from time to answer, changed in place as a vote is
 * (ADR-07). Names are shown per time: who's free is the point.
 *
 * The card closes as a poll does, at its end time or early by its organizer
 * or a `channels:manage` holder. The organizer then **Schedule**s a time: the
 * New event editor opens filled in with it, and once the event is made the
 * card links to it and closes (`scheduleFindTime` in `./chat-client`). Times
 * are stored in UTC and drawn in each viewer's own time zone.
 */

export const FIND_TIME_ACTION_TYPE = "availability";

export {
  FIND_TIME_ANSWERS,
  FIND_TIME_DURATION_MAX_MINUTES,
  FIND_TIME_DURATION_MIN_MINUTES,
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
  /** Set by the server when the card is closed early or scheduled. */
  closed_at?: string;
  closed_by?: string | null;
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
  return {
    title: card.title,
    ...(note && note.trim() !== "" ? { note } : {}),
    duration_minutes: duration,
    options,
    ...(closesAt ? { closes_at: closesAt } : {}),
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

/** A close choice folded into a line: "Answers close in 3 days". */
export function findTimeCloseSummary(choice: FindTimeCloseChoice): string {
  const found =
    FIND_TIME_CLOSE_CHOICES.find((each) => each.id === choice) ??
    FIND_TIME_CLOSE_CHOICES.find(
      (each) => each.id === DEFAULT_FIND_TIME_CLOSE,
    )!;
  return found.minutes === null
    ? "Answers don't close"
    : `Answers close in ${found.label}`;
}

/**
 * Where a new time starts in a form: the evening after the last time the
 * draft holds, so adding a few walks through the week; or tomorrow at 7 PM
 * for the first. Local to the organizer.
 */
export function nextFindTimeStart(
  startsAt: readonly string[],
  now: number,
): Date {
  const latest = startsAt
    .map((value) => Date.parse(value))
    .filter((at) => !Number.isNaN(at))
    .sort((a, b) => b - a)[0];
  const next = new Date(latest ?? now);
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
export function findTimeOptionEnd(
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

/**
 * An option in a few words, for the leading line, in full words as every
 * date is: "Thursday, December 4 · 7 PM".
 */
export function findTimeOptionShort(
  option: FindTimeOption,
  now: number = Date.now(),
): string {
  const day = formatWeekdayDay(option.starts_at, new Date(now)) ?? "";
  return `${day} · ${formatClockShort(option.starts_at)}`;
}

/**
 * The line that says whose clock the times are on: "Times are in your time
 * zone (EST)". A chapter's members travel and study abroad, so the card says
 * it rather than leaving a member to wonder.
 */
export function findTimeZoneLine(now: number): string {
  try {
    const zone = new Intl.DateTimeFormat(undefined, { timeZoneName: "short" })
      .formatToParts(new Date(now))
      .find((part) => part.type === "timeZoneName")?.value;
    return zone
      ? `Times are in your time zone (${zone})`
      : "Times are in your time zone";
  } catch {
    return "Times are in your time zone";
  }
}

export interface FindTimeOptionTally {
  yes: string[];
  maybe: string[];
  no: string[];
}

export interface FindTimeTally {
  /** Each option's members by answer, in the order they first answered. */
  byOption: Record<string, FindTimeOptionTally>;
  /** Members who answered at least one time. */
  people: number;
  /** The viewer's answers, by option id. */
  mine: Record<string, FindTimeAnswer>;
}

const ANSWERS: ReadonlySet<string> = new Set(FIND_TIME_ANSWERS);

/**
 * Who answered what, from the raw `chat_message_actions` rows on the
 * message (one `availability` row per member). Times the card doesn't list
 * and answers it doesn't know are dropped, as the server drops them.
 */
export function tallyFindTime(
  message: Pick<ChatMessage, "actions">,
  payload: FindTimePayload,
  viewerId: string | null,
): FindTimeTally {
  const byOption: Record<string, FindTimeOptionTally> = {};
  for (const option of payload.options) {
    byOption[option.id] = { yes: [], maybe: [], no: [] };
  }
  const rows = message.actions
    .filter((action) => action.action_type === FIND_TIME_ACTION_TYPE)
    .slice()
    .sort((a, b) => (a.created_at ?? "").localeCompare(b.created_at ?? ""));
  let people = 0;
  let mine: Record<string, FindTimeAnswer> = {};
  for (const row of rows) {
    const answers = readAnswers(row.payload, byOption);
    const entries = Object.entries(answers);
    if (entries.length === 0) continue;
    people += 1;
    for (const [optionId, answer] of entries) {
      byOption[optionId]![answer].push(row.user_id);
    }
    if (viewerId && row.user_id === viewerId) mine = answers;
  }
  return { byOption, people, mine };
}

function readAnswers(
  payload: unknown,
  known: Record<string, unknown>,
): Record<string, FindTimeAnswer> {
  const raw = (payload as { answers?: unknown } | null)?.answers;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const answers: Record<string, FindTimeAnswer> = {};
  for (const [optionId, answer] of Object.entries(raw)) {
    if (
      optionId in known &&
      typeof answer === "string" &&
      ANSWERS.has(answer)
    ) {
      answers[optionId] = answer as FindTimeAnswer;
    }
  }
  return answers;
}

/**
 * The time that's winning: the most Yes, then the most If needed, then the
 * earliest. `null` until someone has said Yes or If needed to anything.
 */
export function leadingFindTimeOption(
  payload: FindTimePayload,
  tally: FindTimeTally,
): FindTimeOption | null {
  let best: FindTimeOption | null = null;
  let bestScore = [0, 0];
  for (const option of payload.options) {
    const counts = tally.byOption[option.id];
    const score = [counts?.yes.length ?? 0, counts?.maybe.length ?? 0];
    if (
      score[0]! > bestScore[0]! ||
      (score[0] === bestScore[0] && score[1]! > bestScore[1]!)
    ) {
      best = option;
      bestScore = score;
    }
  }
  return best;
}

/** "14 yes, 2 if needed" for an option, or "No answers yet". */
export function findTimeCountsLine(
  counts: FindTimeOptionTally | undefined,
): string {
  const yes = counts?.yes.length ?? 0;
  const maybe = counts?.maybe.length ?? 0;
  const no = counts?.no.length ?? 0;
  const parts = [
    ...(yes ? [`${yes} yes`] : []),
    ...(maybe ? [`${maybe} if needed`] : []),
    ...(no ? [`${no} no`] : []),
  ];
  return parts.length ? parts.join(", ") : "No answers yet";
}

/**
 * The line under the title that says where it stands: the scheduled time once
 * it is one, else the leading time and its counts ("Leading: Thursday,
 * December 4 · 7 PM · 14 yes, 2 if needed"), or `null` while nobody has said yes or if
 * needed to anything.
 */
export function findTimeLeadLine(
  payload: FindTimePayload,
  tally: FindTimeTally,
): string | null {
  const scheduled = scheduledFindTimeOption(payload);
  if (scheduled) return `Scheduled: ${findTimeOptionShort(scheduled)}`;
  const lead = leadingFindTimeOption(payload, tally);
  if (!lead) return null;
  const counts = tally.byOption[lead.id];
  const yes = counts?.yes.length ?? 0;
  const maybe = counts?.maybe.length ?? 0;
  const said = [
    ...(yes ? [`${yes} yes`] : []),
    ...(maybe ? [`${maybe} if needed`] : []),
  ].join(", ");
  return `Leading: ${findTimeOptionShort(lead)} · ${said}`;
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

/**
 * The card's eyebrow on both clients: "Find a time · Scheduled" once it is,
 * "Find a time · Closed" once it takes no answers, "Find a time · No end
 * date" while open with no end time, else plain "Find a time".
 */
export function findTimeEyebrow(payload: FindTimePayload, now: number): string {
  if (scheduledFindTimeOption(payload)) return "Find a time · Scheduled";
  if (isCardClosed(payload, now)) return "Find a time · Closed";
  if (!payload.closes_at) return "Find a time · No end date";
  return "Find a time";
}

/**
 * The footer: how many of the times the viewer has answered, or how many
 * people have, then when it ends ("Ends Friday at 6 PM") while open.
 */
export function findTimeFooter(
  payload: FindTimePayload,
  tally: FindTimeTally,
  now: number,
): string {
  const answered = Object.keys(tally.mine).length;
  const total = payload.options.length;
  const who =
    answered > 0
      ? answered === total
        ? "You answered every time"
        : `You answered ${answered} of ${total} times`
      : tally.people === 0
        ? "No one has answered yet"
        : `${tally.people === 1 ? "1 person" : `${tally.people} people`} answered`;
  const ends = isCardClosed(payload, now)
    ? null
    : formatEndsLabel("Ends", payload.closes_at, new Date(now));
  return ends ? `${who} · ${ends}` : who;
}

/**
 * Who gave `answer` for a time, "You" first and then in the order they first
 * answered, the first `shown` by name and the rest counted: a sign-up's
 * holders line (`signupHoldersLine`), so the two cards name people alike.
 */
export function findTimeNamesLine(
  members: readonly string[],
  viewerId: string | null,
  nameOf: (userId: string) => string,
  shown = 3,
): string {
  return signupHoldersLine(members, viewerId, nameOf, shown);
}

// ── Answering ───────────────────────────────────────────────────────────

/**
 * The answers a tap sends: the viewer's map with `answer` set for `optionId`,
 * or cleared when it was already that answer (a second tap takes it back).
 * The whole map goes every time; an empty one clears every answer and the
 * API keeps the row, as an emptied vote does.
 */
export function availabilityPayload(
  mine: Readonly<Record<string, FindTimeAnswer>>,
  optionId: string,
  answer: FindTimeAnswer,
): { answers: Record<string, FindTimeAnswer> } {
  const answers = { ...mine };
  if (answers[optionId] === answer) delete answers[optionId];
  else answers[optionId] = answer;
  return { answers };
}

/** The viewer's last tap, while the card hasn't caught up with it. */
export interface PendingFindTimeAnswers {
  answers: Record<string, FindTimeAnswer>;
  /** `Date.now()` at the tap. */
  at: number;
}

/**
 * The answers a tap sends from a card, built on the member's last tap while
 * it is fresh, as a multi-choice vote is (`castPollVote`): an answer isn't
 * optimistic, so a second tap before the first answer comes back would
 * otherwise drop the first.
 */
export function castAvailability(
  tally: FindTimeTally,
  pending: { current: PendingFindTimeAnswers | null },
  optionId: string,
  answer: FindTimeAnswer,
  now: number = Date.now(),
): { answers: Record<string, FindTimeAnswer> } {
  const base =
    pending.current && now - pending.current.at < POLL_PICKS_PENDING_MS
      ? pending.current.answers
      : tally.mine;
  const next = availabilityPayload(base, optionId, answer);
  pending.current = { answers: next.answers, at: now };
  return next;
}

/** Whether the card takes answers: open, on the server, and not deleted. */
export function canAnswerFindTime(
  message: Pick<ChatMessage, "_status" | "is_deleted">,
  payload: FindTimePayload,
  now: number,
): boolean {
  return canActOnMessage(message) && !isCardClosed(payload, now);
}

// ── Scheduling ──────────────────────────────────────────────────────────

export const CLOSE_FIND_TIME_CONFIRM_TITLE = "Close Find a time?";
export const CLOSE_FIND_TIME_CONFIRM_BODY =
  "No one can answer or change their answers after it closes, and it can't be reopened. You can still schedule a time.";
export const CLOSE_FIND_TIME_CONFIRM_LABEL = "Close";
/**
 * Close's row in a message's menu (#7590): the card's name goes with it
 * there, since the menu has no card around it, as Close poll and Close
 * sign-ups carry theirs. The question it asks is the card's own.
 */
export const CLOSE_FIND_TIME_MENU_LABEL = "Close Find a time";
export const SCHEDULE_FIND_TIME_LABEL = "Schedule";
export const VIEW_SCHEDULED_EVENT_LABEL = "View event";
/** Schedule's name for a screen reader: "Schedule Thursday, December 4 · …". */
export function scheduleFindTimeSpoken(optionLabel: string): string {
  return `${SCHEDULE_FIND_TIME_LABEL} ${optionLabel}`;
}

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
 * Whether the viewer is offered Schedule on the card's times: they organize
 * it (its creator, or a `channels:manage` holder, `isCardOrganizer`), their
 * role can make events, and no time has been scheduled yet. Open or closed:
 * the usual moment is after answers close.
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
 * What New event opens with when the organizer schedules `option`: the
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

/** The screen-reader name of an answer button: "Yes for Thursday, …, chosen". */
export function findTimeAnswerSpoken(
  answer: FindTimeAnswer,
  optionLabel: string,
  chosen: boolean,
): string {
  return `${FIND_TIME_ANSWER_LABELS[answer]} for ${optionLabel}${chosen ? ", your answer" : ""}`;
}
