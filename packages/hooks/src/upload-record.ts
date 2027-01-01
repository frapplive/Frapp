import { codeOf, responseStatusOf, statusOf } from "@repo/api-sdk";
import { deadFetchMessage } from "@repo/observability";
import {
  captureUiEvent,
  getRecorder,
} from "@repo/observability/identified-posthog";

/**
 * Records one file going up. It passes our API by, so it would show nowhere: a
 * row says how it ended, and past ten seconds, or when the app is left, one
 * says that it is still going. Neither for one the phone's own uploader sends
 * (`byThePhone`), which goes on after the app has closed.
 */
export async function recordUpload<T>(
  work: () => Promise<T>,
  { byThePhone }: { byThePhone?: boolean } = {},
): Promise<T> {
  const ended = getRecorder()?.upload(byThePhone);
  try {
    const result = await work();
    ended?.({ outcome: "ok" });
    return result;
  } catch (error) {
    const name = (error as { name?: unknown } | null)?.name;
    ended?.({ outcome: name === "AbortError" ? "abandoned" : "failed", error });
    throw error;
  }
}

/** What a signed link's PUT failed with, recorded as it failed. */
const putFailures = new WeakSet<object>();

/**
 * Records one file that didn't upload (`upload-failed`, #8706), where its
 * upload settles: once per file, though the files of one pick share the error
 * of the one request that asked for their links. On 2026-12-22 five photo
 * picks failed before any request went out, and PostHog held only that photos
 * were picked.
 *
 * The phone also records here a pick that failed before there was anything to
 * send: the picker, the camera or the re-encode threw (#9010).
 *
 * An upload its member stopped is not a failure. The error's message is never
 * sent: a platform's can hold a file's path.
 */
export function recordUploadFailure(error: unknown): void {
  // An abort on a phone can carry no reason at all.
  if (typeof error !== "object" || error === null) return;
  const { name, failure } = error as { name?: unknown; failure?: unknown };
  if (name === "AbortError" || putFailures.has(error)) return;
  const status = statusOf(error) ?? responseStatusOf(error);
  // `ResumableUploadError` says which way a video's upload failed.
  const reason = typeof failure === "string" ? failure : undefined;
  captureUiEvent(
    "upload-failed",
    {
      kind: uploadFailureKind(error, status, reason),
      status: status ?? "none",
      code: codeOf(error) ?? reason ?? (typeof name === "string" ? name : null),
    },
    error,
  );
}

/**
 * Records a failed PUT to a signed link, which every web upload makes. Each
 * PUT fails with an error of its own, so a surface that also records where its
 * upload settles doesn't record it again.
 */
export function recordPutFailure(error: unknown): void {
  recordUploadFailure(error);
  if (typeof error === "object" && error !== null) putFailures.add(error);
}

/**
 * What the phone's own uploaders (`expo-file-system`) throw when no answer
 * came: a meeting recording's, then every photo's and file's, which names
 * itself differently on iOS and on Android (the module's own name, whatever
 * went wrong).
 */
const PHONE_UPLOAD_UNANSWERED: readonly (string | null)[] = [
  "ERR_UNABLE_TO_UPLOAD",
  "ERR_FILESYSTEM_CANNOT_UPLOAD",
  "FileSystemLegacyModule",
];

function uploadFailureKind(
  error: object,
  status: number | undefined,
  reason: string | undefined,
): "network" | "refused" | "error" {
  if (
    reason === "network" ||
    PHONE_UPLOAD_UNANSWERED.includes(codeOf(error)) ||
    deadFetchMessage(error) !== undefined
  ) {
    return "network";
  }
  return status !== undefined || reason !== undefined ? "refused" : "error";
}
