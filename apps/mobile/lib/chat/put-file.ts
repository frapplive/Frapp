import * as FileSystem from "expo-file-system/legacy";
import { abortable, throwIfAborted } from "@repo/api-sdk/abort";
import {
  SignedUploadError,
  storageRefusalStatus,
  UPLOAD_REJECTED_COPY,
} from "@repo/hooks/put-signed-upload";

/** How much of an upload has gone up, from 0 to 1. */
export type UploadProgress = (sent: number) => void;

/** The phone's copy of the file went before it was sent. */
class UploadFileGoneError extends Error {
  constructor() {
    super("The file to upload has gone.");
    this.name = "UploadFileGoneError";
  }
}

/**
 * PUT the file at `uri` to a signed upload URL. Resolves on a 2xx, and
 * throws a `SignedUploadError` for any other answer, as web's PUT does.
 * `onProgress` is told the share of the bytes sent as they go (the composer's
 * ring, #8179), and `signal` stops the request where it is, so a removed
 * photo leaves no file behind (#8543).
 */
export async function putFile(
  signedUrl: string,
  uri: string,
  contentType: string,
  {
    onProgress,
    signal,
  }: { onProgress?: UploadProgress; signal?: AbortSignal } = {},
): Promise<void> {
  throwIfAborted(signal);
  // `useUploadSignedUrl` in `@repo/hooks` is not reachable from here: it
  // PUTs a DOM `File`, which React Native has no equivalent of for a
  // `file://` URI. `uploadAsync` with BINARY_CONTENT is the same request
  // — raw bytes, one Content-Type header — made from a URI instead.
  const options: FileSystem.FileSystemUploadOptions = {
    httpMethod: "PUT",
    uploadType: FileSystem.FileSystemUploadType.BINARY_CONTENT,
    headers: { "Content-Type": contentType },
    // `uploadAsync` defaults to a BACKGROUND session, which on iOS hands
    // the request to the system's background transfer daemon: it is built
    // to survive the app being suspended, not to be quick, and it added
    // seconds to every upload while the member watched. The trade: a
    // foreground task stops if the app is suspended mid-PUT, and
    // `uploadPickedImage` starts it over when the member is back. With
    // photos shrunk first (`PHOTO_MAX_EDGE`) a PUT is a second or two.
    sessionType: FileSystem.FileSystemSessionType.FOREGROUND,
  };
  const task = FileSystem.createUploadTask(signedUrl, uri, options, (data) => {
    if (data.totalBytesExpectedToSend > 0) {
      onProgress?.(data.totalBytesSent / data.totalBytesExpectedToSend);
    }
  });
  const stop = () => void task.cancelAsync().catch(() => undefined);
  signal?.addEventListener("abort", stop, { once: true });
  const response = await abortable(task.uploadAsync(), signal)
    .catch(async (error: unknown) => {
      if (signal?.aborted) throw error;
      // A file that has gone fails with the same code as a lost connection,
      // and that is a fault of ours to hear of.
      const file = await FileSystem.getInfoAsync(uri).catch(() => null);
      throw file?.exists === false ? new UploadFileGoneError() : error;
    })
    .finally(() => signal?.removeEventListener("abort", stop));
  // No answer at all, without an error either: the phone dropped the request.
  if (!response) {
    throw Object.assign(new Error("The upload got no answer."), {
      failure: "network",
    });
  }
  if (response.status < 200 || response.status >= 300) {
    throw new SignedUploadError(
      storageRefusalStatus(response.status, response.body),
      UPLOAD_REJECTED_COPY,
    );
  }
}
