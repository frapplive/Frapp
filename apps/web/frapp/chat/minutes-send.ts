import { statusOf } from "@repo/api-sdk";
import { FORWARD_RETRY_BODY } from "@repo/hooks/forward-destinations";

/**
 * The words of sending posted minutes from a conversation's composer
 * (#7285): the strip's remove, why they can't wait or go, and the offline
 * hold. The card's own words are `MINUTES_CARD_WORDS` in `@repo/validation`.
 */
export const MINUTES_SEND_WORDS = {
  /** The strip's remove, as Forward's is "Don't forward". */
  stop: "Don't send",
  /**
   * The conversation picked has no composer for this member, or the API
   * refuses (403 / 404): the minutes or the conversation are out of reach.
   */
  unavailable:
    "You can't send these minutes there. They may have been deleted, or you may no longer be able to post in that conversation.",
  /** Under the field while minutes wait offline: like a forward, no outbox. */
  offline:
    "You're offline. You can send these minutes once you're back online.",
} as const;

/** What a failed send says: whether trying again can help (`forwardFailureBody`). */
export function minutesSendFailureBody(error: unknown): string {
  const status = statusOf(error);
  if (status === 403 || status === 404) return MINUTES_SEND_WORDS.unavailable;
  return FORWARD_RETRY_BODY;
}
