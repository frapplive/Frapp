import { statusOf } from "@repo/api-sdk";
import type { StagedMinutes } from "@repo/chat-core/staged-minutes";
import { errorCopy } from "@repo/hooks/error-copy";
import { FORWARD_RETRY_BODY } from "@repo/hooks/forward-destinations";
import type { MeetingMinutes } from "@repo/hooks/use-meetings";
import { minutesCardLine } from "@repo/validation";

/*
 * Posted minutes on their way to a conversation (#7285), on the phone: what
 * the event page stages for the composer's strip, and the strip's words.
 * No hooks here, so the composer and the event page read it as plain data.
 */

/**
 * The phone's words for posted minutes waiting above a composer (#7285),
 * beside the shared card words (`MINUTES_CARD_WORDS`): the strip's remove,
 * the line while offline, and why a send didn't go.
 */
export const MINUTES_SEND_WORDS = {
  /** The strip's remove: nothing is sent. */
  remove: "Don't send",
  /** Under the field while minutes wait offline: a send has no outbox. */
  offline:
    "You're offline. You can send these minutes once you're back online.",
  /**
   * The conversation picked has no composer for the card to wait above, or
   * the server refused it there (403 / 404: the conversation or the minutes
   * are out of reach now).
   */
  unavailable:
    "You can't send these minutes there. They may no longer be posted, or you may no longer be able to post in that conversation.",
} as const;

/** Why a send of minutes didn't go, said under the strip. */
export function minutesSendFailureBody(error: unknown): string {
  const status = statusOf(error);
  if (status === 403 || status === 404) return MINUTES_SEND_WORDS.unavailable;
  if (status === 400) return errorCopy(error);
  return FORWARD_RETRY_BODY;
}

/**
 * What the composer's strip names for posted minutes: the meeting's name and
 * the card's line ("Sunday, November 29 · Chapter meeting"), read off the
 * minutes as the event page holds them. The card itself is the server's.
 */
export function stagedMinutesOf(
  meeting: Pick<
    MeetingMinutes,
    "id" | "event_name" | "event_start_time" | "meeting_type" | "other_label"
  >,
): StagedMinutes {
  return {
    meetingId: meeting.id,
    name: meeting.event_name,
    text: minutesCardLine({
      starts_at: meeting.event_start_time,
      meeting_type: meeting.meeting_type,
      other_label: meeting.other_label,
    }),
  };
}
