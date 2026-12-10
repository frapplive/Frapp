import { statusOf } from "@repo/api-sdk";
import { MINUTES_CARD_WORDS } from "@repo/validation";
import { errorCopy } from "./error-copy";
import { FORWARD_RETRY_BODY } from "./forward-destinations";

/**
 * Why a send of posted minutes to a conversation didn't go (#7285), said
 * under the composer's strip on web and the phone: out of reach (403 / 404:
 * the minutes or the conversation), the API's own reason for a 400, or
 * that trying again may help.
 */
export function minutesSendFailureBody(error: unknown): string {
  const status = statusOf(error);
  if (status === 403 || status === 404) return MINUTES_CARD_WORDS.unavailable;
  if (status === 400) return errorCopy(error);
  return FORWARD_RETRY_BODY;
}
