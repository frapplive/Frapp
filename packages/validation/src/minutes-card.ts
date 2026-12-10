import { isMeetingType, meetingTypeLabel, type MeetingType } from "./meetings";

/**
 * Posted minutes sent to a channel (#7285, board R15Meetings "The card a
 * channel gets"; `spec/behavior/meetings.md` § Sending minutes to a channel):
 * a chat message of `kind: "minutes"` whose card is a link with the meeting's
 * name and day, never the minutes' words, because a channel can hold people
 * the meeting didn't invite.
 *
 * The payload is the server's own (`MeetingService.channelCardFor`): the
 * client names only the minutes, so nobody can put another name or day on
 * them. One reader here for the API, the chat cards on web and the phone,
 * and the words an older build shows instead.
 */
export interface MinutesCardPayload {
  meeting_id: string;
  /** The event the minutes are on; `null` once that event was deleted. */
  event_id: string | null;
  /** The meeting's name, the event's as the minutes copied it. */
  title: string;
  /** When the meeting started, an ISO instant. */
  starts_at: string;
  meeting_type: MeetingType;
  other_label: string | null;
  /**
   * True when the sender typed no note, so the message's `content` is the
   * server's one line for builds that can't draw the card
   * ({@link minutesCardFallback}). The card then draws no note above it.
   */
  content_is_label: boolean;
}

/** The words the card and its fallback use. */
export const MINUTES_CARD_WORDS = {
  /** The card's type line, and what a reply quote or a pin calls it. */
  type: "Minutes",
  open: "Open",
  /**
   * "Chapter meeting", "Exec meeting", or an Other meeting's own label: the
   * type's name as the editor heads it (`meetingTypeLabel`), with "meeting"
   * after a type's name but never after a label the chapter wrote, so an
   * unlabelled Other reads "Other meeting".
   */
  meetingKind: (type: MeetingType, otherLabel: string | null) => {
    const name = meetingTypeLabel(type, otherLabel);
    return name === meetingTypeLabel(type) ? `${name} meeting` : name;
  },
  /** The menu row on the event page's posted minutes. */
  sendToChannel: "Send to a channel",
  /** The picker's title. */
  pickerTitle: "Send minutes to",
  /** A screen reader's announcement once the card is in the conversation. */
  sent: "Minutes sent",
  /** The composer strip's remove, as Forward's is "Don't forward": nothing is sent. */
  dontSend: "Don't send",
  /**
   * The conversation picked has no composer for this member, or the API
   * refused the send there (403 / 404): the minutes or the conversation are
   * out of reach now.
   */
  unavailable:
    "You can't send these minutes there. They may no longer be posted, or you may no longer be able to post in that conversation.",
  /** Under the field while minutes wait offline: like a forward, no outbox. */
  offline:
    "You're offline. You can send these minutes once you're back online.",
} as const;

/** The card's payload, or `null` when it doesn't read as one. */
export function readMinutesCardPayload(
  payload: unknown,
): MinutesCardPayload | null {
  if (!payload || typeof payload !== "object") return null;
  const p = payload as Record<string, unknown>;
  if (typeof p.meeting_id !== "string" || p.meeting_id === "") return null;
  if (typeof p.title !== "string") return null;
  if (typeof p.starts_at !== "string" || Number.isNaN(Date.parse(p.starts_at)))
    return null;
  if (!isMeetingType(p.meeting_type)) return null;
  return {
    meeting_id: p.meeting_id,
    event_id: typeof p.event_id === "string" && p.event_id ? p.event_id : null,
    title: p.title,
    starts_at: p.starts_at,
    meeting_type: p.meeting_type,
    other_label: typeof p.other_label === "string" ? p.other_label : null,
    content_is_label: p.content_is_label === true,
  };
}

/**
 * "Sunday, November 29", in `timeZone` when given (the server's fallback
 * names the sender's), else the reader's own.
 */
export function minutesCardDay(startsAt: string, timeZone?: string): string {
  const options: Intl.DateTimeFormatOptions = {
    weekday: "long",
    month: "long",
    day: "numeric",
  };
  try {
    return new Intl.DateTimeFormat("en-US", {
      ...options,
      ...(timeZone ? { timeZone } : {}),
    }).format(new Date(startsAt));
  } catch {
    // A zone this runtime doesn't know: the instant's own day in UTC.
    return new Intl.DateTimeFormat("en-US", {
      ...options,
      timeZone: "UTC",
    }).format(new Date(startsAt));
  }
}

/** The card's line: "Sunday, November 29 · Chapter meeting". */
export function minutesCardLine(
  card: Pick<MinutesCardPayload, "starts_at" | "meeting_type" | "other_label">,
  timeZone?: string,
): string {
  return `${minutesCardDay(card.starts_at, timeZone)} · ${MINUTES_CARD_WORDS.meetingKind(card.meeting_type, card.other_label)}`;
}

/**
 * The message's `content` when the sender typed no note: what a build that
 * can't draw the card shows instead (it reads an unknown kind as text).
 * "Minutes · Chapter · Sunday, November 29 · Chapter meeting".
 */
export function minutesCardFallback(
  card: Pick<
    MinutesCardPayload,
    "title" | "starts_at" | "meeting_type" | "other_label"
  >,
  timeZone?: string,
): string {
  const title = card.title.trim();
  return [
    MINUTES_CARD_WORDS.type,
    title || null,
    minutesCardLine(card, timeZone),
  ]
    .filter(Boolean)
    .join(" · ");
}
