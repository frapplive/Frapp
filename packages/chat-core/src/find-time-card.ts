import {
  formatClockShort,
  formatEndsLabel,
  formatWeekdayDay,
} from "@repo/formatting";
import {
  FIND_TIME_ANSWERS,
  findTimeResult,
  type FindTimeAnswer,
  type FindTimeOptionTally,
  type FindTimeResult,
} from "@repo/validation";
import { isCardClosed } from "./card-closing";
import { cardFacts } from "./card-lines";
import {
  canAnswerFindTime,
  canScheduleFindTime,
  FIND_TIME_ANSWER_LABELS,
  FIND_TIME_DURATION_CHOICES,
  findTimeOptionLabel,
  scheduledFindTimeOption,
  tallyFindTime,
  type FindTimeOption,
  type FindTimePayload,
  type FindTimeTally,
} from "./find-times";
import { signupHoldersLine } from "./signups";
import type { ChatMessage } from "./types";

/**
 * What a Find a time card draws (#9181), worked out once for web and the
 * phone: a line per time with three answer buttons, how many have answered,
 * and, once answers are in, the event it became or what its organizer is
 * asked. The cards hold only what is folded open.
 */

/** The card's own words, the same on both apps. */
export const FIND_TIME_CARD_WORDS = {
  type: "Find a time",
  scheduled: "Scheduled",
  closed: "Closed",
  noEndDate: "No end date",
  noAnswers: (closed: boolean) => (closed ? "No answers" : "No answers yet"),
  /** Everyone who answered for this time said No. */
  nobody: (closed: boolean) => (closed ? "Nobody" : "Nobody yet"),
  everyone: "Everyone answered",
  noAnswer: (closed: boolean) => (closed ? "No answer" : "No answer yet"),
  tied: (count: number) => `${count} times tied`,
  answered: (count: number, of: number | null) =>
    of !== null
      ? `${count} of ${of} answered`
      : `${count === 1 ? "1 person" : `${count} people`} answered`,
  nobodyAnswered: (closed: boolean) =>
    closed ? "No one answered" : "No one has answered yet",
  /** The organizer's own way to the event, before answers are in and after. */
  makeNow: "Make the event now",
  make: "Make the event",
  /** On a time the card isn't asking about, once it asks. */
  makeInstead: "Use this time instead",
  viewEvent: "View event",
  /** What pressing one of the tied times makes, for a screen reader. */
  makeAt: (time: string) => `Make the event: ${time}`,
  /** An answer button's name for a screen reader. */
  answerFor: (answer: FindTimeAnswer, time: string) =>
    `${FIND_TIME_ANSWER_LABELS[answer]} for ${time}`,
} as const;

/** How many names an opened time lists under each answer before it counts. */
const NAMES_SHOWN = 8;

/**
 * How long a card set to make its event may sit closed before the event is
 * offered by hand anyway. The server makes it within five minutes of
 * the closing time; past this it has failed, or Events is off there.
 */
const MAKING_MS = 15 * 60 * 1000;

/** One proposed time, as its row reads. */
export interface FindTimeRow {
  id: string;
  /** "Tuesday, December 29". */
  day: string;
  /** "7 PM". */
  time: string;
  /** "3 yes, 1 if needed". */
  counts: string;
  /** The bar: how many of the people here said each, from 0 to 1. */
  yesShare: number;
  maybeShare: number;
  mine: FindTimeAnswer | null;
  /** The time in full, for what a screen reader calls the row's buttons. */
  label: string;
  /**
   * Its link to New event once it is opened, for whoever may make it, or
   * `null`. A time the card asks about has its button there already.
   */
  makeLabel: string | null;
}

/**
 * What the organizer is asked once answers are in: to make the event at the
 * time that won, or to pick between the times nothing could decide.
 */
export type FindTimeAsk =
  | { kind: "make"; optionId: string }
  | { kind: "pick"; times: { optionId: string; label: string }[] };

export interface FindTimeCardView {
  type: string;
  /** "1.5 hours · EST", over the answers' headings. */
  facts: string;
  rows: FindTimeRow[];
  footer: string;
  canAnswer: boolean;
  ask: FindTimeAsk | null;
  /** The event it became, which is then all the card shows. */
  made: { eventId: string; when: string; counts: string | null } | null;
  tally: FindTimeTally;
  closed: boolean;
}

export function findTimeCardView({
  message,
  payload,
  viewerId,
  readerIds,
  canAct,
  canManageChannels,
  canCreateEvents,
  now,
}: {
  message: Pick<
    ChatMessage,
    "actions" | "sender_id" | "_status" | "is_deleted"
  >;
  payload: FindTimePayload;
  viewerId: string | null;
  /** Who can read the conversation, or `null` while that isn't known. */
  readerIds: readonly string[] | null;
  /** Whether this conversation's cards take anything at all from the viewer. */
  canAct: boolean;
  canManageChannels: boolean;
  canCreateEvents: boolean;
  now: number;
}): FindTimeCardView {
  const tally = tallyFindTime(message, payload, viewerId);
  const closed = isCardClosed(payload, now);
  const scheduled = scheduledFindTimeOption(payload);
  const mayMake =
    canAct &&
    canScheduleFindTime(
      message,
      payload,
      viewerId,
      canManageChannels,
      canCreateEvents,
    );
  // Offering the event while the server makes it would make a second one.
  const offersEvent = mayMake && !(closed && isBeingMade(payload, now));
  const result = findTimeResult(payload.options, tally.byOption, now);
  const tied = closed && result.verdict === "tied" ? result.best.length : 0;
  const ask =
    offersEvent && closed && message.sender_id === viewerId
      ? askOf(result)
      : null;
  const people = Math.max(readerIds?.length ?? 0, tally.answered.length, 1);

  return {
    type: cardFacts(
      FIND_TIME_CARD_WORDS.type,
      scheduled && FIND_TIME_CARD_WORDS.scheduled,
    ),
    facts: cardFacts(
      lengthLabel(payload.duration_minutes),
      zoneName(payload.options[0]!.starts_at),
    ),
    rows: payload.options.map((option) => {
      const counts = tally.byOption[option.id]!;
      return {
        id: option.id,
        day: dayOf(option, now),
        time: formatClockShort(option.starts_at),
        counts:
          findTimeCounts(counts) ??
          (counts.no.length > 0
            ? FIND_TIME_CARD_WORDS.nobody(closed)
            : FIND_TIME_CARD_WORDS.noAnswers(closed)),
        yesShare: counts.yes.length / people,
        maybeShare: counts.maybe.length / people,
        mine: tally.mine[option.id] ?? null,
        label: findTimeOptionLabel(option, payload, now),
        makeLabel: offersEvent ? makeLabelOf(option.id, ask, closed) : null,
      };
    }),
    footer: footerOf(payload, tally, readerIds, closed, tied, now),
    canAnswer: canAct && !!viewerId && canAnswerFindTime(message, payload, now),
    ask,
    made: scheduled && {
      eventId: payload.event_id!,
      when: findTimeOptionLabel(scheduled, payload, now),
      counts: findTimeCounts(tally.byOption[scheduled.id]!),
    },
    tally,
    closed,
  };
}

/**
 * Who gave each answer for one time, then who here has given none, each
 * "You" first and the rest counted past {@link NAMES_SHOWN}. An answer
 * nobody gave is left out.
 */
export function findTimeNames(
  { tally, closed }: Pick<FindTimeCardView, "tally" | "closed">,
  optionId: string,
  readerIds: readonly string[] | null,
  viewerId: string | null,
  nameOf: (userId: string) => string,
): { label: string; names: string }[] {
  const counts = tally.byOption[optionId];
  if (!counts) return [];
  const answered = new Set(FIND_TIME_ANSWERS.flatMap((each) => counts[each]));
  return [
    ...FIND_TIME_ANSWERS.map((answer) => ({
      label: FIND_TIME_ANSWER_LABELS[answer],
      who: counts[answer],
    })),
    {
      label: FIND_TIME_CARD_WORDS.noAnswer(closed),
      who: (readerIds ?? []).filter((id) => !answered.has(id)),
    },
  ].flatMap(({ label, who }) =>
    who.length > 0
      ? [
          {
            label,
            names: signupHoldersLine(who, viewerId, nameOf, NAMES_SHOWN),
          },
        ]
      : [],
  );
}

const dayOf = (option: FindTimeOption, now: number) =>
  formatWeekdayDay(option.starts_at, new Date(now)) ?? option.starts_at;

/** "3 yes, 1 if needed", or `null` while nobody has said either. */
function findTimeCounts(counts: FindTimeOptionTally): string | null {
  const parts = [
    counts.yes.length > 0 && `${counts.yes.length} yes`,
    counts.maybe.length > 0 && `${counts.maybe.length} if needed`,
  ].filter((part) => part !== false);
  return parts.length > 0 ? parts.join(", ") : null;
}

/** How long it runs, in the form's own words where it offers that length. */
function lengthLabel(minutes: number): string {
  const offered = FIND_TIME_DURATION_CHOICES.find(
    (choice) => choice.minutes === minutes,
  );
  if (offered) return offered.label;
  return minutes % 30 === 0 ? `${minutes / 60} hours` : `${minutes} min`;
}

/**
 * The viewer's own time zone in short ("EST") as it is on that day, since
 * people travel and study abroad; `null` where the device can't name it.
 */
function zoneName(at: string): string | null {
  try {
    return (
      new Intl.DateTimeFormat(undefined, { timeZoneName: "short" })
        .formatToParts(new Date(at))
        .find((part) => part.type === "timeZoneName")?.value ?? null
    );
  } catch {
    return null;
  }
}

function footerOf(
  payload: FindTimePayload,
  tally: FindTimeTally,
  readerIds: readonly string[] | null,
  closed: boolean,
  tied: number,
  now: number,
): string {
  const words = FIND_TIME_CARD_WORDS;
  const said = new Set(tally.answered);
  // Someone who answered and left isn't one of the people still being waited on.
  const here = readerIds?.filter((id) => said.has(id)).length ?? 0;
  const everyone =
    readerIds !== null && readerIds.length > 0 && here === readerIds.length;
  const who = everyone
    ? words.everyone
    : tally.answered.length === 0
      ? words.nobodyAnswered(closed)
      : readerIds
        ? words.answered(here, readerIds.length)
        : words.answered(tally.answered.length, null);
  const ends = closed
    ? !everyone && words.closed
    : payload.closes_at
      ? formatEndsLabel("Ends", payload.closes_at, new Date(now))
      : words.noEndDate;
  return cardFacts(who, ends, tied > 0 && words.tied(tied));
}

/** Whether the server is still about to make this closed card's event. */
function isBeingMade(payload: FindTimePayload, now: number): boolean {
  if (payload.on_end !== "make" || payload.ended_at) return false;
  const closedAt = Date.parse(payload.closed_at ?? payload.closes_at ?? "");
  return now - closedAt < MAKING_MS;
}

function makeLabelOf(
  optionId: string,
  ask: FindTimeAsk | null,
  closed: boolean,
): string | null {
  if (!ask) {
    return closed ? FIND_TIME_CARD_WORDS.make : FIND_TIME_CARD_WORDS.makeNow;
  }
  const asked =
    ask.kind === "make"
      ? ask.optionId === optionId
      : ask.times.some((time) => time.optionId === optionId);
  return asked ? null : FIND_TIME_CARD_WORDS.makeInstead;
}

function askOf({
  verdict,
  best,
}: FindTimeResult<FindTimeOption>): FindTimeAsk | null {
  if (best.length === 0) return null;
  if (verdict === "won") return { kind: "make", optionId: best[0]!.id };
  return {
    kind: "pick",
    times: best.map((option) => ({
      optionId: option.id,
      label: pickLabel(option),
    })),
  };
}

/**
 * "7 PM on Tuesday, December 29": the clock first, since two times that tied
 * are often on one day and a narrow button cuts its end, and no year, which
 * the time's own row says.
 */
function pickLabel(option: FindTimeOption): string {
  const at = option.starts_at;
  return `${formatClockShort(at)} on ${formatWeekdayDay(at, new Date(at)) ?? at}`;
}
