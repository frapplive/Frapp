import {
  codeOf,
  isDefinitiveClientError,
  isServerBusy,
  responseStatusOf,
  serverMessageOf,
  statusOf,
} from "@repo/api-sdk";
import {
  FRATERNAL_ORDER_WORDS,
  OFFLINE_COPY,
  refusalCopy,
  SERVER_BUSY_COPY,
  STATUS_ERROR_COPY,
  TRY_AGAIN,
  toastLine,
} from "@repo/validation";
import {
  SignedUploadError,
  SignedUploadTimeoutError,
  UPLOAD_TIMED_OUT_COPY,
} from "./put-signed-upload";
import { ResumableUploadError } from "./resumable-upload";

/**
 * The message of a refusal whose code starts with `prefix` ("school."), for
 * a feature whose refusals are all sentences written for members in
 * `@repo/validation`: shown as sent. `null` for any other failure.
 */
export function sentRefusalOf(error: unknown, prefix: string): string | null {
  if (!error || typeof error !== "object") return null;
  const { code, message } = error as { code?: unknown; message?: unknown };
  return typeof code === "string" &&
    code.startsWith(prefix) &&
    typeof message === "string" &&
    message.trim()
    ? message
    : null;
}

/**
 * The one map from a failed call to what a member reads, shared by web and
 * mobile (writing.md §3).
 *
 * A failure is told in the chapter's words, never the system's: no HTTP
 * status, no class-validator sentence (`name must be shorter than…`), no
 * `Forbidden`, no `Failed to fetch`. The caller says **what** failed (a toast
 * title, `Couldn't save the event`) and passes its own reason as the
 * fallback; this function supplies the **why and what next** when the failure
 * itself says more than the fallback can.
 *
 * In order:
 *
 * 1. An error the client wrote for members ({@link MemberFacingError}, and a
 *    refused upload's {@link SignedUploadError}, whose message each surface
 *    writes) shows its own message; a refused upload that was too large, or
 *    of a type the bucket bars, says so, and an upload that stopped answering
 *    ({@link SignedUploadTimeoutError}) says that.
 * 2. A refusal the API names with a code, or with one of the guard sentences
 *    the shared matchers already read (module off, subscription lapsed).
 * 3. A server sentence in `SERVER_MESSAGE_COPY` (`@repo/validation`): the refusals that carry
 *    a reason the member can act on, rewritten once here. Apart from a screen
 *    that opts into `serverWritesForMembers`, this is the only way a server
 *    message reaches the screen; anything else the server says is dropped,
 *    because it was written for a developer.
 * 4. The status: no connection, signed out, not allowed, gone, too large, too
 *    many tries.
 * 5. The caller's fallback, for the statuses whose meaning depends on the
 *    screen (a 400 or 409 the map doesn't know, a 5xx).
 */
export function errorCopy(
  error: unknown,
  fallback = TRY_AGAIN,
  options: ErrorCopyOptions = {},
): string {
  if (error instanceof MemberFacingError) return error.message;
  if (error instanceof SignedUploadTimeoutError) return UPLOAD_TIMED_OUT_COPY;
  if (error instanceof SignedUploadError) {
    return error.status === 413 || error.status === 415
      ? STATUS_ERROR_COPY[error.status]!
      : error.message;
  }

  if (error instanceof ResumableUploadError && error.failure === "too_large") {
    return STATUS_ERROR_COPY[413]!;
  }

  if (isServerBusy(error)) return SERVER_BUSY_COPY;

  const known = serverCopyOf(error);
  if (known) return known;

  const status = statusOf(error) ?? responseStatusOf(error);
  const message = serverMessageOf(error);
  if (status !== undefined && message) {
    if (
      options.serverWritesForMembers &&
      REFUSAL_STATUSES.has(status) &&
      isMemberSentence(message)
    ) {
      return message;
    }
  }

  if (status === undefined) {
    return isNetworkFailure(error) ? OFFLINE_COPY : fallback;
  }
  return STATUS_ERROR_COPY[status] ?? fallback;
}

/**
 * One line for an error toast (#8544): what failed, then why, in `errorCopy`'s
 * words: "Couldn't save the event. No connection." With no reason a member
 * could use (a 5xx), it is what failed alone.
 */
export function failureLine(
  error: unknown,
  what: string,
  options?: ErrorCopyOptions,
): string {
  const line = toastLine(what, errorCopy(error, what, options));
  return /[.!?]$/.test(line) ? line : `${line}.`;
}

/**
 * What the failure itself says, in the chapter's words, or `null`: a refusal
 * the API names by code or guard sentence, or a server sentence in
 * `SERVER_MESSAGE_COPY`. For a screen with its own copy per status (the
 * study timer's), which wants the specific reason when there is one and its
 * own words otherwise. Never the raw server text.
 */
export function serverCopyOf(error: unknown): string | null {
  const code = codeOf(error);
  const status = statusOf(error) ?? responseStatusOf(error);
  // A message on something with no status is a client `Error`'s, not the
  // server's, so only a code is read from it.
  const message = status === undefined ? null : serverMessageOf(error);
  return refusalCopy({ status, code, message });
}

/**
 * An error whose message was written for members, thrown by client code so
 * {@link errorCopy} shows it as is. A plain `Error`'s message is not shown,
 * because most of them were written for whoever reads the console
 * (`The API did not return an import id.`).
 */
export class MemberFacingError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "MemberFacingError";
  }
}

export interface ErrorCopyOptions {
  /**
   * The screen's routes write their refusals for the person reading them
   * (linking a Discord account, in Linked apps), so a 400, 403,
   * 409 or 503 sentence the map doesn't know is shown when it reads as one: it
   * opens like a sentence and names no permission key or route. Underscores
   * stay, because a Discord name carries them.
   * Off by default; a screen opts in only when it has read its routes' throws.
   */
  serverWritesForMembers?: boolean;
}

const REFUSAL_STATUSES = new Set([400, 403, 409, 503]);

/** A sentence with nothing of the system's in it. */
function isMemberSentence(message: string): boolean {
  if (!/^[A-Z0-9#"]/.test(message)) return false;
  if (/\b[a-z-]+:[a-z-]+\b/.test(message)) return false; // permission keys
  if (/\(\*\)|\b(endpoint|route|header|uuid|idempotency)\b/i.test(message)) {
    return false;
  }
  return true;
}

/**
 * Whether a failure with no status is a dropped connection: `fetch`'s
 * `TypeError` (`Failed to fetch` in Chrome, `Load failed` in Safari,
 * `NetworkError…` in Firefox, `Network request failed` in React Native), or
 * an abort or timeout. Read by message, not by `TypeError` alone, because a
 * bug's `Cannot read properties of undefined` is a `TypeError` too.
 */
function isNetworkFailure(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  if (error.name === "AbortError" || error.name === "TimeoutError") return true;
  return /failed to fetch|^load failed$|network ?(request|error)|timed? ?out/i.test(
    error.message,
  );
}

export { TRY_AGAIN };

/**
 * Whether a failed write earns a **Try again** button beside its message: the
 * same call, sent again, may go through. True for a request that got no
 * answer (a dropped connection or a timeout, read by message as `errorCopy`
 * reads it), a 5xx, and an intermediary's 408, 460 or 499; false for any
 * other statusless failure (location denied, a client bug, an abort), for a
 * refusal the API decided (any other 4xx, the throttler's 429 included), which
 * would only be refused again (a busy server's 429 is not one: `isServerBusy`),
 * and for an error the client wrote for members. It is the API retry policy's one predicate
 * (`isDefinitiveClientError`, `spec/ui/resilience/api-retry.md`), read through
 * chat-core's wrapped status too.
 *
 * The client's own retries have already run by the time a write reaches its
 * failure message, so this is the member's retry, not another automatic one.
 * A recording's notes are the one write that also asks by itself on it
 * (`spec/ui/resilience/api-retry.md` § Writes).
 */
export function canTryAgain(error: unknown): boolean {
  if (
    error instanceof MemberFacingError ||
    error instanceof SignedUploadError
  ) {
    return false;
  }
  if (isServerBusy(error)) return true;
  const status = statusOf(error) ?? responseStatusOf(error);
  if (status !== undefined) return !isDefinitiveClientError(status);
  // No status: only a request that got no answer. A device refusal (location
  // denied, no geolocation) or a bug thrown in client code fails the same way
  // every time, and an abort was the member's own doing.
  return isDeadRequest(error);
}

/**
 * Whether a file that didn't upload is worth trying again: `canTryAgain` for
 * an upload, which asks for a fresh link and sends the bytes again each time
 * (#8544). So it is also true for the throttler's 429 (the next try waits
 * the minute out, `waitOutRateLimit`), for a PUT the bucket refused for
 * anything but the file itself (a spent or lapsed link), and for a failure
 * with no status (the phone's upload rejects in the platform's words, which
 * no message check can list). False when the file or the member was refused.
 */
export function canRetryUpload(error: unknown): boolean {
  if (error instanceof MemberFacingError) return false;
  if (error instanceof SignedUploadError) {
    return error.status !== 413 && error.status !== 415;
  }
  // A video's: too large stays too large. `rejected` may be a lapsed link.
  if (error instanceof ResumableUploadError) {
    return error.failure !== "too_large";
  }
  const status = statusOf(error) ?? responseStatusOf(error);
  return (
    status === undefined || status === 429 || !isDefinitiveClientError(status)
  );
}

/** `expo/fetch`'s rejection when no answer came: `fetch failed: <native>`. */
const EXPO_FETCH_FAILED = /^fetch failed: /;

function isDeadRequest(error: unknown): boolean {
  if (!(error instanceof Error) || error.name === "AbortError") return false;
  if (EXPO_FETCH_FAILED.test(error.message)) {
    return !/aborted/i.test(error.message);
  }
  // Safari's dead fetch, which Sentry's fetch instrumentation suffixes with
  // the host (`Load failed (api.frapp.live)`) where `isNetworkFailure`
  // expects it bare.
  if (/^load failed \([^()]*\)$/i.test(error.message)) return true;
  return isNetworkFailure(error);
}

/** The server failed, and nothing more is known. */
export const LOAD_FAILURE_SERVER_COPY =
  "Something went wrong on our side. Retry in a moment.";

/**
 * A read refused for its sign-in token. On mobile that means the token lapsed
 * while the app was suspended and a fresh one is on its way: the screen
 * retries by itself when it lands (`apps/mobile/lib/query-client.ts`), and an
 * account that really is gone is signed out by `onUnauthorized`, which takes
 * the member off this screen. "You've been signed out" was untrue in both
 * cases (FRAPP-API-E, 2026-11-12).
 */
export const LOAD_FAILURE_SIGN_IN_COPY =
  "Refreshing your sign-in. This reloads in a moment.";

/**
 * The second line of a screen's "Couldn't load …" state, by what actually
 * failed (`spec/ui/design-system/writing.md` §3). It reads the same
 * map as {@link errorCopy}, so a load and an action refused for the same
 * reason say the same thing: no response is {@link OFFLINE_COPY}, a refusal
 * the map knows (module off, subscription lapsed) says so, a status says what
 * it means, and anything else is the server's fault.
 *
 * One fixed line used to cover every load failure, and whichever cause it
 * named was wrong for the others ("Confirm your chapter access" sent a member
 * on a dropped connection to their officers). A 401 says the sign-in is being
 * refreshed ({@link LOAD_FAILURE_SIGN_IN_COPY}).
 */
export function describeLoadFailure(error: unknown): string {
  const status = statusOf(error) ?? responseStatusOf(error);
  if (status === undefined) return OFFLINE_COPY;
  if (status === 401) return LOAD_FAILURE_SIGN_IN_COPY;
  return errorCopy(error, LOAD_FAILURE_SERVER_COPY);
}

/**
 * What a refused fraternal order write says (#6529), on web and the phone: a
 * 409 is someone else's change to the class since it was read, and anything
 * else reads as `failureLine` says it: every caller is a toast.
 */
export function fraternalOrderErrorCopy(
  error: unknown,
  fallback: string,
): string {
  return statusOf(error) === 409
    ? FRATERNAL_ORDER_WORDS.conflict
    : failureLine(error, fallback);
}
