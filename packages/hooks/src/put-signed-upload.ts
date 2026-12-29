import { recordPutFailure, recordUpload } from "./upload-record";

/**
 * The one PUT to a Supabase Storage signed upload URL, shared by every web
 * upload surface (chat attachments, documents, backwork, service proof).
 *
 * Deliberately a plain async function, not a hook: the Documents folder
 * import runs it inside a bounded worker pool and counts failures per file, which a single
 * `useMutation` pending state can't model. `useUploadSignedUrl` wraps it for
 * the chat composer, which does want the mutation state.
 *
 * ## Why the caller passes the content type
 *
 * A signed upload URL pins no content type: the bucket checks the PUT's own
 * `content-type` against its `allowed_mime_types`. The type to send is the one
 * the caller resolved and the API validated when it minted the URL, not the
 * browser's `file.type`, which is empty for legacy Office files and for several
 * formats a Discord archive is full of (.heic, .mkv, .avif). An empty type
 * fails the bucket's allowlist.
 */

import { abortReason, throwIfAborted } from "@repo/api-sdk/abort";
import { countsAsUnsaved } from "@repo/chat-core/unsaved-work";

/** How many files are on their way up. */
let going = 0;
countsAsUnsaved(() => going > 0);

/** What a refused upload says when its surface has nothing more specific. */
export const UPLOAD_REJECTED_COPY =
  "The upload didn't go through. Check the file's size and type, then try again.";

/** A PUT the storage bucket answered with a non-2xx status. */
export class SignedUploadError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "SignedUploadError";
  }
}

/**
 * What the bucket refused an upload with. Storage answers most refusals with
 * an HTTP 400 and puts the real status in the body
 * (`{"statusCode":"415","error":"invalid_mime_type",...}`), so a file it
 * will never take (413, 415) can be told from a link that lapsed (#8544).
 */
export function storageRefusalStatus(status: number, body: unknown): number {
  if (typeof body !== "string") return status;
  try {
    const named = Number(
      (JSON.parse(body) as { statusCode?: unknown } | null)?.statusCode,
    );
    return Number.isInteger(named) && named >= 400 ? named : status;
  } catch {
    return status;
  }
}

/**
 * How long one PUT may take before it is given up on. `fetch` reports no
 * upload progress, so this caps the whole PUT rather than a quiet spell, and
 * is generous on purpose: a minute, plus a second for every 32 KB (about
 * 0.25 Mbps, a crowded campus network). A 3 MB file gets about two and a half
 * minutes; one at backwork's 100 MB cap, about fifty-five.
 *
 * `sharedBy` is how many uploads the caller runs side by side: they split the
 * link, so each one's allowance for its bytes grows by that much (the
 * Documents folder import runs 6 at once). An idle
 * timeout read from upload progress would need neither guess (#7140).
 *
 * Without a bound a PUT the network never answered left its surface on
 * "Uploading" for as long as the tab stayed open, with no error and no Retry
 * (staging, 2026-11-17, #5402).
 */
export function signedUploadTimeoutMs(bytes: number, sharedBy = 1): number {
  return 60_000 + Math.ceil(bytes / 32_000) * 1_000 * Math.max(1, sharedBy);
}

/** What a PUT that ran past its time says, written for members. */
export const UPLOAD_TIMED_OUT_COPY = "The upload stopped responding.";

/**
 * A PUT that got no answer within its time ({@link signedUploadTimeoutMs}).
 * Shaped like the API client's own `RequestTimeoutError` (a `TypeError`,
 * "Network request timed out"), so the shared rules read it as a request
 * that got no answer: `canTryAgain` offers Try again, and the query error
 * reporter files it as a network failure, not a code bug. `errorCopy` words
 * it for members ({@link UPLOAD_TIMED_OUT_COPY}).
 */
export class SignedUploadTimeoutError extends TypeError {
  constructor(readonly afterMs: number) {
    super("Network request timed out");
    this.name = "TypeError";
  }
}

export interface PutSignedUploadInput {
  signedUrl: string;
  body: Blob;
  /** The type the upload URL was requested with. */
  contentType: string;
  /** Send `x-upsert: true`, so a retried PUT to the same path overwrites. */
  upsert?: boolean;
  /**
   * The message the thrown `SignedUploadError` carries, which each surface
   * shows its member verbatim (through `errorCopy`), so it is written for
   * members and never names the storage status. Defaults to a plain "didn't
   * go through".
   */
  describeRejection?: (status: number) => string;
  /** Stops the PUT, for a caller that gives up on an upload itself. */
  signal?: AbortSignal;
  /**
   * How long the PUT may take before it fails with a
   * {@link SignedUploadTimeoutError}. Defaults to
   * {@link signedUploadTimeoutMs} of the body's size; every PUT is bounded.
   */
  timeoutMs?: number;
  /**
   * Told the share of the body sent so far, from 0 to 1, as it goes (the
   * composer's ring over a photo going up, #8179). `fetch` reports no upload
   * progress, so with this the PUT goes by `XMLHttpRequest`, with the same
   * answers: the same errors, the same time limit, the same abort.
   */
  onProgress?: (sent: number) => void;
}

/**
 * PUTs `body` to `signedUrl`. Resolves on a 2xx; throws `SignedUploadError`
 * on any other status, and `SignedUploadTimeoutError` once `timeoutMs` pass
 * with no answer (the fetch is aborted). A network failure rejects with
 * `fetch`'s own error, and the caller's own abort with the signal's reason.
 */
export async function putSignedUpload(
  input: PutSignedUploadInput,
): Promise<void> {
  going += 1;
  try {
    await recordUpload(() => putToSignedUrl(input));
  } catch (error) {
    recordPutFailure(error);
    throw error;
  } finally {
    going -= 1;
  }
}

async function putToSignedUrl({
  signedUrl,
  body,
  contentType,
  upsert = false,
  describeRejection = () => UPLOAD_REJECTED_COPY,
  signal,
  timeoutMs = signedUploadTimeoutMs(body.size),
  onProgress,
}: PutSignedUploadInput): Promise<void> {
  const headers: Record<string, string> = { "content-type": contentType };
  if (upsert) headers["x-upsert"] = "true";
  throwIfAborted(signal);
  if (onProgress && typeof XMLHttpRequest !== "undefined") {
    return putWithProgress({
      signedUrl,
      body,
      headers,
      describeRejection,
      signal,
      timeoutMs,
      onProgress,
    });
  }
  // One controller the fetch listens to, aborted by the caller's signal or by
  // the clock, whichever comes first. Built by hand rather than with
  // `AbortSignal.any` / `AbortSignal.timeout`, which older Safari lacks.
  const controller = new AbortController();
  const stop = () => controller.abort(abortReason(signal));
  signal?.addEventListener("abort", stop, { once: true });
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  let response: Response;
  try {
    response = await fetch(signedUrl, {
      method: "PUT",
      body,
      headers,
      signal: controller.signal,
    });
  } catch (error) {
    if (timedOut) throw new SignedUploadTimeoutError(timeoutMs);
    throw error;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", stop);
  }
  if (!response.ok) {
    const status = storageRefusalStatus(
      response.status,
      await textOf(response),
    );
    throw new SignedUploadError(status, describeRejection(status));
  }
}

async function textOf(response: Response): Promise<string | null> {
  try {
    return await response.text();
  } catch {
    return null;
  }
}

/**
 * {@link putSignedUpload} by `XMLHttpRequest`, whose upload events say how
 * far the body has got. Answers as the fetch does: a non-2xx status is a
 * `SignedUploadError`, no answer in time a `SignedUploadTimeoutError`, a
 * network failure a `TypeError`, and the caller's abort its signal's reason.
 */
function putWithProgress({
  signedUrl,
  body,
  headers,
  describeRejection,
  signal,
  timeoutMs,
  onProgress,
}: {
  signedUrl: string;
  body: Blob;
  headers: Record<string, string>;
  describeRejection: (status: number) => string;
  signal: AbortSignal | undefined;
  timeoutMs: number;
  onProgress: (sent: number) => void;
}): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    const request = new XMLHttpRequest();
    const stop = () => request.abort();
    const done = () => signal?.removeEventListener("abort", stop);
    request.open("PUT", signedUrl);
    for (const [name, value] of Object.entries(headers)) {
      request.setRequestHeader(name, value);
    }
    request.timeout = timeoutMs;
    request.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) {
        onProgress(event.loaded / event.total);
      }
    };
    request.onload = () => {
      done();
      if (request.status >= 200 && request.status < 300) {
        onProgress(1);
        resolve();
      } else {
        const status = storageRefusalStatus(
          request.status,
          request.responseText,
        );
        reject(new SignedUploadError(status, describeRejection(status)));
      }
    };
    request.onerror = () => {
      done();
      reject(new TypeError("Failed to fetch"));
    };
    request.ontimeout = () => {
      done();
      reject(new SignedUploadTimeoutError(timeoutMs));
    };
    request.onabort = () => {
      done();
      reject(abortReason(signal));
    };
    signal?.addEventListener("abort", stop, { once: true });
    request.send(body);
  });
}
