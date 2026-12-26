import {
  FIND_TIME_ANSWERS,
  FIND_TIME_DURATION_MAX_MINUTES,
  FIND_TIME_DURATION_MIN_MINUTES,
  FIND_TIME_NOTE_MAX_LENGTH,
  FIND_TIME_OPTION_MAX_AHEAD_DAYS,
  FIND_TIME_OPTIONS_MAX,
  FIND_TIME_OPTIONS_MIN,
  FIND_TIME_TITLE_MAX_LENGTH,
  readFindTimeEnding,
  type FindTimeAnswer,
  type FindTimeEnding,
} from '@repo/validation';
import { normalizeClosesAt } from './card-closing';

/**
 * Rules for a Find a time card in chat (`kind: 'find_time'`, #6335).
 *
 * The organizer proposes a few start times for one event of a set length;
 * each member answers Yes, If needed or No for each. Like a sign-up card, the
 * card is composed by a client, so it is checked and rebuilt on send rather
 * than stored as sent: the answer route trusts its option ids, and the
 * Schedule route trusts its times.
 *
 * A member's answers are their one `chat_message_actions` row with
 * `action_type = 'availability'` and `payload.answers`, a map from option id
 * to `yes`, `maybe` or `no`, the whole map on every tap (one row per
 * member, changed in place as a vote is). A time the member hasn't answered
 * is absent from the map.
 *
 * The card closes as a poll does: at its end time (`closes_at`), or early by
 * its creator or a `channels:manage` holder (`closed_at` / `closed_by`,
 * written only by `ChatCardService.closeCard`). Scheduling a time
 * (`ChatFindTimeService.schedule`) closes it too and records the event it made
 * (`scheduled_option_id` / `event_id`). A client never writes any of those.
 *
 * `on_end` says what happens once answers are in (#9181): the event is made
 * at the time that won, or the organizer is asked. `FindTimeEndingService`
 * does it and stamps `ended_at`, so it happens once. A card with no `on_end`
 * was posted by an app from before the choice, and nothing is done for it.
 */

/** The action type of a member's answers on a Find a time card. */
export const AVAILABILITY_ACTION_TYPE = 'availability';

/** The longest option id a card may carry. Clients make 8-character ids. */
const OPTION_ID_MAX_LENGTH = 32;

const OPTION_MAX_AHEAD_MS =
  FIND_TIME_OPTION_MAX_AHEAD_DAYS * 24 * 60 * 60 * 1000;

const ANSWERS: ReadonlySet<string> = new Set(FIND_TIME_ANSWERS);

export interface FindTimeOption {
  id: string;
  /** When the event would start (ISO, UTC). */
  starts_at: string;
}

export interface FindTimeCard {
  title: string;
  /** Details under the title, or absent. */
  note?: string;
  /** How long the event would run. */
  duration_minutes: number;
  /** The proposed times, earliest first. */
  options: FindTimeOption[];
  /** When answers end on their own (ISO), or absent for no end time. */
  closes_at?: string;
  /** What happens once answers are in, or absent on an older app's card. */
  on_end?: FindTimeEnding;
  /** Set only by the server; never taken from a client. */
  closed_at?: string;
  /** Absent when it closed because everyone had answered. */
  closed_by?: string;
  /** When the server did what `on_end` asks. */
  ended_at?: string;
  scheduled_option_id?: string;
  event_id?: string;
}

/**
 * The card as it is stored, or the reason it can't be. Text is trimmed, a
 * blank note is dropped, the times are sorted earliest first, and any key the
 * card doesn't define is left out, which includes a client's attempt at the
 * server-written fields.
 */
export function normalizeFindTimeCard(
  payload: unknown,
  now: number = Date.now(),
): { card: FindTimeCard } | { error: string } {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return { error: 'Find a time needs a title and the times to choose from' };
  }
  const raw = payload as Record<string, unknown>;

  const title = typeof raw.title === 'string' ? raw.title.trim() : '';
  if (!title) return { error: 'Find a time needs a title' };
  if (title.length > FIND_TIME_TITLE_MAX_LENGTH) {
    return {
      error: `A Find a time title can be at most ${FIND_TIME_TITLE_MAX_LENGTH} characters`,
    };
  }

  let note: string | undefined;
  if (raw.note != null) {
    if (typeof raw.note !== 'string') {
      return { error: 'Find a time’s details must be text' };
    }
    const trimmed = raw.note.trim();
    if (trimmed.length > FIND_TIME_NOTE_MAX_LENGTH) {
      return {
        error: `Find a time’s details can be at most ${FIND_TIME_NOTE_MAX_LENGTH} characters`,
      };
    }
    if (trimmed) note = trimmed;
  }

  const duration = raw.duration_minutes;
  if (
    typeof duration !== 'number' ||
    !Number.isInteger(duration) ||
    duration < FIND_TIME_DURATION_MIN_MINUTES ||
    duration > FIND_TIME_DURATION_MAX_MINUTES
  ) {
    return {
      error: `Find a time’s length must be ${FIND_TIME_DURATION_MIN_MINUTES} minutes to ${FIND_TIME_DURATION_MAX_MINUTES / 60} hours`,
    };
  }

  if (!Array.isArray(raw.options)) {
    return { error: 'Find a time needs the times to choose from' };
  }
  if (
    raw.options.length < FIND_TIME_OPTIONS_MIN ||
    raw.options.length > FIND_TIME_OPTIONS_MAX
  ) {
    return {
      error: `Find a time needs ${FIND_TIME_OPTIONS_MIN} to ${FIND_TIME_OPTIONS_MAX} times`,
    };
  }

  const seenIds = new Set<string>();
  const seenTimes = new Set<number>();
  const options: { id: string; at: number }[] = [];
  for (const entry of raw.options) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      return { error: 'Each time needs an id and a start' };
    }
    const { id, starts_at } = entry as Record<string, unknown>;
    if (
      typeof id !== 'string' ||
      id.trim() === '' ||
      id.length > OPTION_ID_MAX_LENGTH
    ) {
      return { error: 'Each time needs an id' };
    }
    if (seenIds.has(id)) return { error: 'Two times share an id' };
    seenIds.add(id);
    const at = typeof starts_at === 'string' ? Date.parse(starts_at) : NaN;
    if (Number.isNaN(at)) {
      return { error: 'Each time needs a start date and time' };
    }
    // A past time is kept, as a past end time is: a card queued offline can
    // reach the server after a time its creator picked.
    if (at > now + OPTION_MAX_AHEAD_MS) {
      return { error: 'A time can be at most a year from now' };
    }
    if (seenTimes.has(at)) return { error: 'The same time is listed twice' };
    seenTimes.add(at);
    options.push({ id, at });
  }
  options.sort((a, b) => a.at - b.at);

  const closing = normalizeClosesAt(raw.closes_at, 'Find a time', now);
  if ('error' in closing) return closing;

  const onEnd = readFindTimeEnding(raw.on_end);
  if (raw.on_end != null && !onEnd) {
    return { error: 'Find a time ends by making the event or by asking' };
  }

  return {
    card: {
      title,
      ...(note ? { note } : {}),
      duration_minutes: duration,
      options: options.map(({ id, at }) => ({
        id,
        starts_at: new Date(at).toISOString(),
      })),
      ...(closing.closesAt ? { closes_at: closing.closesAt } : {}),
      ...(onEnd ? { on_end: onEnd } : {}),
    },
  };
}

/**
 * A stored card whose ending is still to come: it says what to do once
 * answers are in, and neither that nor a Schedule has happened. `null` for
 * any other payload, so a caller can't act on a card twice.
 */
export function readUnendedFindTime(
  cardPayload: unknown,
): (FindTimeCard & { on_end: FindTimeEnding }) | null {
  if (!cardPayload || typeof cardPayload !== 'object') return null;
  const card = cardPayload as Partial<FindTimeCard>;
  const onEnd = readFindTimeEnding(card.on_end);
  if (!onEnd || card.ended_at || isFindTimeScheduled(card)) return null;
  if (
    typeof card.title !== 'string' ||
    typeof card.duration_minutes !== 'number' ||
    !Array.isArray(card.options) ||
    card.options.length === 0
  ) {
    return null;
  }
  return { ...(card as FindTimeCard), on_end: onEnd };
}

/** The ids of the card's proposed times, or `null` for a card that can't be read. */
function findTimeOptionIds(cardPayload: unknown): Set<string> | null {
  const options = (cardPayload as { options?: unknown } | null)?.options;
  if (!Array.isArray(options)) return null;
  const ids = new Set<string>();
  for (const option of options) {
    const id = (option as { id?: unknown } | null)?.id;
    if (typeof id === 'string') ids.add(id);
  }
  return ids;
}

/** A proposed time on the card, or `null` when the card doesn't list it. */
export function findTimeOption(
  cardPayload: unknown,
  optionId: string,
): FindTimeOption | null {
  const options = (cardPayload as { options?: unknown } | null)?.options;
  if (!Array.isArray(options)) return null;
  for (const option of options) {
    const { id, starts_at } = (option ?? {}) as Record<string, unknown>;
    if (id === optionId && typeof starts_at === 'string') {
      return { id, starts_at };
    }
  }
  return null;
}

/** Whether the card has been scheduled as an event. */
export function isFindTimeScheduled(cardPayload: unknown): boolean {
  const eventId = (cardPayload as { event_id?: unknown } | null)?.event_id;
  return typeof eventId === 'string' && eventId !== '';
}

/** Whether a member's stored row holds any answer: they may have taken all back. */
export function hasAnsweredFindTime(
  row: { payload?: unknown } | null,
): boolean {
  const answers = (row?.payload as { answers?: unknown } | null | undefined)
    ?.answers;
  return (
    !!answers && typeof answers === 'object' && Object.keys(answers).length > 0
  );
}

/**
 * A member's answers as they are stored, or the reason they can't be. Every
 * key must be one of the card's times and every value an answer; an empty map
 * clears them and keeps the row, as an emptied multi-choice vote does.
 */
export function normalizeAvailabilityAnswers(
  cardPayload: unknown,
  actionPayload: Record<string, unknown>,
): { answers: Record<string, FindTimeAnswer> } | { error: string } {
  const raw = actionPayload.answers;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { error: 'answers must map each time to yes, maybe or no' };
  }
  const known = findTimeOptionIds(cardPayload);
  if (!known) return { error: 'Malformed Find a time card' };
  const answers: Record<string, FindTimeAnswer> = {};
  for (const [optionId, answer] of Object.entries(raw)) {
    if (!known.has(optionId)) {
      return { error: `Invalid time: ${optionId}` };
    }
    if (typeof answer !== 'string' || !ANSWERS.has(answer)) {
      return { error: 'Each answer must be yes, maybe or no' };
    }
    answers[optionId] = answer as FindTimeAnswer;
  }
  return { answers };
}
