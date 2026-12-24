import { MAX_UPLOAD_LABEL } from "@repo/validation";
import {
  pickImage,
  type ImagePickResult,
  type PickedImage,
  type RequestSignedUpload,
} from "@/lib/chat/attachment-upload";
import { uploadPickedImageGated, type GateCopy } from "@/lib/chat/gated-upload";
import { MODULE_REFUSAL_COPY } from "@/lib/module-refusal";
import { SUBSCRIPTION_REFUSAL_COPY } from "@/lib/subscription-refusal";

/**
 * Log hours' photo proof on the phone (`frapp/profile/log-hours-sheet.tsx`).
 *
 * The same two wire steps as web's Log hours
 * (`apps/web/frapp/profile/log-hours-dialog.tsx`): mint a signed URL with
 * `POST /v1/service-entries/proof-upload-url`, PUT the bytes, then send the
 * returned `storage_path` as the create's `proof_path`. The pick and the PUT
 * are `lib/chat/attachment-upload.ts`'s, the pipeline chat, the profile photo,
 * the chapter logo and s21's documents already share, so a fix there reaches
 * this too, and a refused mint is told apart by `lib/chat/gated-upload.ts`,
 * as s21's is. Gated on the `proof` upload kind, the list the API checks.
 *
 * Photos only. s21 takes a PDF from Files through `expo-document-picker`
 * (#3401, `lib/more/document-upload.ts`'s `pickDocumentFile`); whether proof
 * should too is #5149.
 *
 * Nothing here throws: the sheet has no toast, so every failure comes back as
 * a sentence to show in it.
 */

const PROOF_TYPE_REFUSAL =
  "Proof from your phone can be a JPEG, PNG, GIF or WebP photo.";
export const PROOF_SIZE_REFUSAL = `Proof can be up to ${MAX_UPLOAD_LABEL}.`;

/** Pick one photo for the proof row. Sends nothing. Never rejects. */
export function pickProofPhoto(): Promise<ImagePickResult> {
  return pickImage({
    kind: "proof",
    copy: {
      askAccess: "Frapp needs access to your photos to add proof.",
      settingsAccess:
        "Allow photo access for Frapp in Settings to add a photo.",
      type: PROOF_TYPE_REFUSAL,
      size: PROOF_SIZE_REFUSAL,
    },
  });
}

export type ProofUploadResult =
  | { status: "uploaded"; storagePath: string }
  /**
   * Nothing usable landed. `final` is a gate only an officer can lift (the
   * subscription, or the hours module switched off): the mint sits under the
   * same gates as the create, and the sheet withdraws Submit for it.
   */
  | {
      status: "refused";
      reason: string;
      final: boolean;
      /** The same photo may go up on another try. */
      retryable: boolean;
    };

/**
 * The member's sentences for a gate refusal: the mint route sits under the
 * same `@RequireModule('hours')` and subscription gate as the create, so both
 * halves of one Submit say the same thing.
 */
const PROOF_GATE_COPY: GateCopy = {
  subscription: SUBSCRIPTION_REFUSAL_COPY.serviceHours,
  module: MODULE_REFUSAL_COPY.serviceHours,
};

/** Mint a signed URL and PUT the picked photo to it. Never rejects. */
export async function uploadProofPhoto(
  image: PickedImage,
  requestUploadUrl: RequestSignedUpload,
): Promise<ProofUploadResult> {
  const put = await uploadPickedImageGated(
    image,
    requestUploadUrl,
    PROOF_GATE_COPY,
  );
  return put.status === "uploaded"
    ? { status: "uploaded", storagePath: put.image.storagePath }
    : put;
}
