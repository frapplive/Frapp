import * as Crypto from "expo-crypto";
import { File } from "expo-file-system";
import {
  confirmBackworkFields,
  type BackworkFields,
  type useConfirmBackworkUpload,
  type useRequestBackworkUploadUrl,
} from "@repo/hooks";
import { errorCopy } from "@repo/hooks/error-copy";
import {
  MAX_BACKWORK_UPLOAD_BYTES,
  MAX_BACKWORK_UPLOAD_LABEL,
} from "@repo/validation";
import type { PickedImage } from "@/lib/chat/attachment-upload";
import {
  gateRefusalOf,
  uploadPickedImageGated,
  type GateCopy,
} from "@/lib/chat/gated-upload";
import { pickedFor } from "@/lib/more/document-upload";
import { MODULE_REFUSAL_COPY } from "@/lib/module-refusal";
import { SUBSCRIPTION_REFUSAL_COPY } from "@/lib/subscription-refusal";
import { trackUpload } from "@/lib/uploads-in-flight";

/**
 * One file to Backwork from the phone: the same three calls as web's upload,
 * filed for the chapter at once instead of saved as a draft. The phone has no
 * page to cover a name on, so the file goes up as it is and is never a
 * Student copy (`backworkFileUnmet`).
 *
 * A try that failed starts over. When the first one did land and only its
 * answer was lost, the API knows the file by its hash and says it is already
 * there, so nothing is filed twice.
 *
 * It stays in the chapter it began in: a push from another chapter can switch
 * the one that is open while the file is going up.
 */
interface BackworkUploadInto {
  chapterId: string | null;
  requestUploadUrl: ReturnType<
    typeof useRequestBackworkUploadUrl
  >["mutateAsync"];
  confirm: ReturnType<typeof useConfirmBackworkUpload>["mutateAsync"];
}

type BackworkUploadResult =
  /** `title` is the title it is filed under. */
  | { status: "uploaded"; title: string }
  /** `final` is a gate only an officer can lift, so trying again can't win. */
  | { status: "refused"; reason: string; final: boolean };

const GATE_COPY: GateCopy = {
  subscription: SUBSCRIPTION_REFUSAL_COPY.backwork,
  module: MODULE_REFUSAL_COPY.backwork,
};

/** What Backwork takes from the phone's pickers: larger files than Documents. */
export const PICKED_FOR_BACKWORK = pickedFor(
  "Backwork",
  MAX_BACKWORK_UPLOAD_BYTES,
  MAX_BACKWORK_UPLOAD_LABEL,
);

export const BACKWORK_UPLOAD_FAILED =
  "Couldn't upload that file. Try again in a moment.";

/** The file's SHA-256 as the API takes it: 64 lowercase hex characters. */
async function hashOf(uri: string): Promise<string> {
  const digest = await Crypto.digest(
    Crypto.CryptoDigestAlgorithm.SHA256,
    await new File(uri).bytes(),
  );
  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}

async function uploadUntracked(
  file: PickedImage,
  fields: BackworkFields,
  { chapterId, requestUploadUrl, confirm }: BackworkUploadInto,
): Promise<BackworkUploadResult> {
  try {
    const fileHash = await hashOf(file.uri);
    const put = await uploadPickedImageGated(
      file,
      (body) => requestUploadUrl({ ...body, chapterId }),
      GATE_COPY,
      BACKWORK_UPLOAD_FAILED,
    );
    if (put.status === "refused") return put;
    const details = confirmBackworkFields(fields, file.filename);
    await confirm({
      chapterId,
      storage_path: put.image.storagePath,
      file_hash: fileHash,
      ...details,
      is_redacted: false,
    });
    return { status: "uploaded", title: details.title };
  } catch (error) {
    const gate = gateRefusalOf(error, GATE_COPY);
    return {
      status: "refused",
      reason: gate ?? errorCopy(error, BACKWORK_UPLOAD_FAILED),
      final: gate !== null,
    };
  }
}

/**
 * Uploads a picked file and files it. Never rejects. Counted as an upload
 * until it settles, so Restart to update waits for it
 * (`lib/uploads-in-flight.ts`).
 */
export function uploadBackworkFile(
  ...args: Parameters<typeof uploadUntracked>
): ReturnType<typeof uploadUntracked> {
  return trackUpload(() => uploadUntracked(...args));
}
