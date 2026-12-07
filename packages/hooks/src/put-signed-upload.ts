/**
 * The one PUT to a Supabase Storage signed upload URL, shared by every web
 * upload surface (chat attachments, documents, backwork, service proof, the
 * Discord archive import).
 *
 * Deliberately a plain async function, not a hook: the Discord import runs it
 * inside a bounded worker pool and counts failures per file, which a single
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
 * How long one PUT may take before it is given up on. `fetch` reports no
 * upload progress, so this caps the whole PUT rather than a quiet spell, and
 * is generous on purpose: a minute, plus a second for every 32 KB (about
 * 0.25 Mbps, a crowded campus network). A 3 MB file gets about two and a half
 * minutes; one at backwork's 100 MB cap, about fifty-five.
 *
 * Without it a PUT the network never answered left its surface on
 * "Uploading" for as long as the tab stayed open, with no error and no Retry
 * (staging, 2026-11-17, #5402).
 */
export function signedUploadTimeoutMs(bytes: number): number {
  return 60_000 + Math.ceil(bytes / 32_000) * 1_000;
}

/** What a PUT that ran past its time says, written for members. */
export const UPLOAD_TIMED_OUT_COPY =
  "This upload stopped responding. Check your connection, then try again.";

/**
 * A PUT that got no answer within its time ({@link signedUploadTimeoutMs}).
 * Named `TimeoutError`, as the browser names its own, so the shared
 * retry rules read it as a request that got no answer (`canTryAgain` offers
 * Try again); `errorCopy` shows its message.
 */
export class SignedUploadTimeoutError extends Error {
  constructor(readonly afterMs: number) {
    super(UPLOAD_TIMED_OUT_COPY);
    this.name = "TimeoutError";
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
}

/**
 * PUTs `body` to `signedUrl`. Resolves on a 2xx; throws `SignedUploadError`
 * on any other status, and `SignedUploadTimeoutError` once `timeoutMs` pass
 * with no answer (the fetch is aborted). A network failure rejects with
 * `fetch`'s own error, and the caller's own abort with the signal's reason.
 */
export async function putSignedUpload({
  signedUrl,
  body,
  contentType,
  upsert = false,
  describeRejection = () => UPLOAD_REJECTED_COPY,
  signal,
  timeoutMs = signedUploadTimeoutMs(body.size),
}: PutSignedUploadInput): Promise<void> {
  const headers: Record<string, string> = { "content-type": contentType };
  if (upsert) headers["x-upsert"] = "true";
  signal?.throwIfAborted();
  // One controller the fetch listens to, aborted by the caller's signal or by
  // the clock, whichever comes first. Built by hand rather than with
  // `AbortSignal.any` / `AbortSignal.timeout`, which older Safari lacks.
  const controller = new AbortController();
  const stop = () => controller.abort(signal?.reason);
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
    throw new SignedUploadError(
      response.status,
      describeRejection(response.status),
    );
  }
}
