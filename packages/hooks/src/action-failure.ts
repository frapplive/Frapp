import { codeOf, responseStatusOf, statusOf } from "@repo/api-sdk";
import { definitiveRefusalMessage } from "@repo/chat-core/chat-client";
import {
  COMPOSER_CARD_WORDS,
  COMPOSER_WORDS,
  OFFLINE_COPY,
  STATUS_ERROR_COPY,
  toastLine,
  UNREACHED_COPY,
} from "@repo/validation";
import {
  canTryAgain,
  errorCopy,
  MemberFacingError,
  SERVER_FAILURE_REASON,
} from "./error-copy";
import {
  FORWARD_FAILED_TITLE,
  FORWARD_REFUSED_BODY,
  FORWARD_UNAVAILABLE_BODY,
} from "./forward-destinations";
import { SignedUploadError } from "./put-signed-upload";
import { ResumableUploadError } from "./resumable-upload";

/** What an error toast says of an action that failed (#8544). */
export type ActionFailure = {
  line: string;
  /** Whether the same thing tried again could go through. */
  retry: boolean;
};

/** Why something failed, empty when nothing more is known than that it did. */
export type FailureReason = { reason: string; retry: boolean };

/**
 * chat-core throws an API answer as an `Error` with the status on its
 * `response` (`throwApiError`): read back as the body it came from, so a
 * refused edit is known for a refusal. Anything else is left as it is.
 */
function apiBodyOf(error: unknown): unknown {
  const statusCode = responseStatusOf(error);
  if (
    !(error instanceof Error) ||
    statusOf(error) !== undefined ||
    statusCode === undefined
  ) {
    return error;
  }
  return { statusCode, message: error.message, code: codeOf(error) };
}

/**
 * Why a chat write or an upload failed, for a member, and whether trying
 * again can work.
 *
 * The API's parsed error body, a plain object, is read by
 * `definitiveRefusalMessage` (#2199): a refusal the API meant says why and
 * will be refused again (posting rights lost since the list loaded, a file
 * it rejects), and a 429 is the rate-limit sentence, which a minute's wait
 * clears. A thrown `Error` (a dropped connection, the storage PUT's
 * `SignedUploadError`) goes through `errorCopy`, which never shows a storage
 * status or `Failed to fetch`. Anything else has no reason to give.
 */
export function failureReason(error: unknown): FailureReason {
  if (error === undefined || error === null) return { reason: "", retry: true };
  const raw = apiBodyOf(
    error instanceof MemberFacingError && error.cause !== undefined
      ? error.cause
      : error,
  );
  if (raw instanceof ResumableUploadError) {
    if (raw.failure === "network")
      return { reason: UNREACHED_COPY, retry: true };
    return raw.failure === "too_large"
      ? { reason: STATUS_ERROR_COPY[413]!, retry: false }
      : { reason: "", retry: true };
  }
  const said =
    definitiveRefusalMessage(raw) ??
    errorCopy(raw, (statusOf(raw) ?? 0) >= 500 ? SERVER_FAILURE_REASON : "");
  return {
    reason: said === OFFLINE_COPY ? UNREACHED_COPY : said,
    retry: canTryActionAgain(raw),
  };
}

/**
 * `canTryAgain`, and the two it leaves out that a member's own press can
 * still get through: the throttler's 429 once its minute is up, and an
 * upload link that lapsed, since each try asks for a new one.
 */
function canTryActionAgain(raw: unknown): boolean {
  if (raw instanceof SignedUploadError) return raw.status !== 413;
  return canTryAgain(raw) || statusOf(raw) === 429;
}

/** An edit the server didn't take. */
export function editFailure(error: unknown): ActionFailure {
  const { reason, retry } = failureReason(error);
  return { line: toastLine(COMPOSER_WORDS.editNotSaved, reason), retry };
}

/** A forward that didn't go. */
export function forwardFailure(error: unknown): ActionFailure {
  const status = statusOf(error);
  if (status === 403 || status === 404) {
    return { line: FORWARD_UNAVAILABLE_BODY, retry: false };
  }
  if (status === 400) return { line: FORWARD_REFUSED_BODY, retry: false };
  const { reason, retry } = failureReason(error);
  return { line: toastLine(FORWARD_FAILED_TITLE, reason), retry };
}

/**
 * A waiting card's Send that failed (#8187): the reason the write gave is
 * the error's message, and the API's answer its `cause`
 * (`composerCardSendError`). A refusal would be refused again (#8279); one
 * with no answer to read may go through.
 */
export function cardFailure(error: unknown): ActionFailure {
  const { message, cause } =
    error instanceof Error ? error : { message: "", cause: undefined };
  const reason = message.trim().replace(/\.$/, "");
  return {
    line: toastLine(
      COMPOSER_CARD_WORDS.couldntSend,
      reason ? `${reason}.` : "",
    ),
    retry: cause === undefined || canTryActionAgain(cause),
  };
}

/**
 * The photos or files of one message that didn't upload, as one line: how
 * many, and why when they all failed for the same reason.
 */
export function uploadsFailure(
  failed: readonly FailureReason[],
  noun: "photo" | "file",
): ActionFailure {
  const reasons = new Set(failed.map((each) => each.reason));
  const [reason = ""] = reasons;
  return {
    line: toastLine(
      COMPOSER_WORDS.uploadsFailed(failed.length, noun),
      reasons.size === 1 ? reason : "",
    ),
    retry: failed.some((each) => each.retry),
  };
}
